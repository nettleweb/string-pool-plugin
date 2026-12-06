import { parse } from "acorn";
import id from "./id.js";
// These properties either hold primitive values or metadata. Everything else
// on an ESTree node is a child node (or an array of child nodes).
const NON_CHILD_KEYS = new Set(["type", "start", "end", "range", "loc"]);
export default class Rewriter {
    #prefix = "_$S" + (Math.floor(Date.now() / 1000) % 10).toString(36);
    #counter = 0;
    #stringMap = new Map();
    get map() {
        return this.#stringMap;
    }
    #identifier(value) {
        const map = this.#stringMap;
        let key = map.get(value);
        if (key == null)
            map.set(value, key = this.#prefix + id(this.#counter++));
        return key;
    }
    #walk(node, context, state) {
        this.#visit(node, context, state);
        for (const key of Object.keys(node)) {
            if (NON_CHILD_KEYS.has(key))
                continue;
            const child = node[key];
            if (child == null)
                continue;
            if (Array.isArray(child)) {
                for (const item of child) {
                    if (item != null && typeof item.type === "string")
                        this.#walk(item, { parent: node, key }, state);
                }
            }
            else if (typeof child.type === "string") {
                this.#walk(child, { parent: node, key }, state);
            }
        }
    }
    #visit(node, context, state) {
        switch (node.type) {
            case "Literal":
                this.#visitLiteral(node, context, state);
                break;
            case "MemberExpression":
                this.#visitMember(node, state);
                break;
            case "TemplateLiteral":
                this.#visitTemplate(node, context, state);
                break;
            case "Property":
                this.#visitProperty(node, context, state);
                break;
            case "MethodDefinition":
            case "PropertyDefinition":
                this.#visitDefinition(node, state);
                break;
        }
    }
    #propertyKey(key) {
        if (key.type === "Identifier")
            return key.name;
        if (key.type === "Literal") {
            const value = key.value;
            if (typeof value === "string")
                return value;
        }
        return null;
    }
    #visitLiteral(node, context, state) {
        const { parent, key } = context;
        if (parent != null && key === "key" &&
            (parent.type === "Property" || parent.type === "MethodDefinition" || parent.type === "PropertyDefinition")) {
            // Non-computed keys are handled by their owning node so that we can
            // add the computed brackets only once (and avoid "__proto__").
            if (!parent.computed)
                return;
            const name = this.#propertyKey(node);
            if (name != null)
                state.edits.push({ start: node.start, end: node.end, text: this.#identifier(name) });
            return;
        }
        if (parent != null && key === "property" && parent.type === "MemberExpression" &&
            parent.computed) {
            // Computed member access converts its operand with ToPropertyKey, so
            // primitive literals can safely be represented by their string form.
            const name = this.#propertyKey(node);
            if (name != null)
                state.edits.push({ start: node.start, end: node.end, text: this.#identifier(name) });
            return;
        }
        if (typeof node.value !== "string")
            return;
        if (parent != null) {
            switch (parent.type) {
                // Module specifiers and import attributes must stay literals by
                // grammar, so they cannot be replaced by pool variables.
                case "ImportDeclaration":
                case "ExportAllDeclaration":
                case "ExportNamedDeclaration":
                case "ImportAttribute":
                case "ImportSpecifier":
                case "ExportSpecifier":
                    return;
            }
            // "use strict", "use asm" and friends must remain directives.
            if (parent.type === "ExpressionStatement" && parent.directive != null)
                return;
        }
        state.edits.push({ start: node.start, end: node.end, text: this.#identifier(node.value) });
    }
    #visitMember(node, state) {
        if (node.computed || node.property.type !== "Identifier")
            return;
        const index = state.tokenIndex.get(node.property.start);
        if (index == null || index === 0)
            return;
        // Locate the actual "." / "?." token instead of assuming it touches the
        // object. This keeps parentheses such as "(a).b" intact, and editing
        // the token separately preserves comments between the dot and the name.
        const previous = state.tokens[index - 1];
        if (previous.type.label !== "." && previous.type.label !== "?.")
            return;
        state.edits.push({ start: previous.start, end: previous.end, text: node.optional ? "?.[" : "[" }, { start: node.property.start, end: node.property.end, text: this.#identifier(node.property.name) }, { start: node.property.end, end: node.property.end, text: "]" });
    }
    #visitTemplate(node, context, state) {
        // A tagged template observes the raw strings, so it must stay untouched.
        if (context.parent != null && context.parent.type === "TaggedTemplateExpression" && context.key === "quasi")
            return;
        if (node.expressions.length === 0) {
            const cooked = node.quasis[0]?.value.cooked;
            if (typeof cooked === "string")
                state.edits.push({ start: node.start, end: node.end, text: this.#identifier(cooked) });
            return;
        }
        // For an untagged template, each quasi can be safely replaced with a
        // substitution of its cooked value. Substitutions still go through
        // ToString, so the result (and the evaluation order) is unchanged.
        for (const quasi of node.quasis) {
            const cooked = quasi.value.cooked;
            if (typeof cooked === "string" && cooked.length > 0)
                state.edits.push({
                    start: quasi.start,
                    end: quasi.end,
                    text: "${" + this.#identifier(cooked) + "}",
                });
        }
    }
    #visitProperty(node, context, state) {
        if (node.computed)
            return;
        const key = node.key;
        const name = this.#propertyKey(key);
        if (name == null)
            return;
        // A non-computed "__proto__" data property in an object literal sets
        // the prototype instead of creating an own property. Making it computed
        // would change the program's behaviour.
        if (context.parent != null && context.parent.type === "ObjectExpression" &&
            !node.shorthand && !node.method && node.kind === "init" && name === "__proto__")
            return;
        const keyId = this.#identifier(name);
        state.edits.push(node.shorthand
            ? { start: key.start, end: key.start, text: "[" + keyId + "]:" }
            : { start: key.start, end: key.end, text: "[" + keyId + "]" });
    }
    #visitDefinition(node, state) {
        if (node.computed)
            return;
        // "constructor" as a computed class key is a regular method, not the
        // class constructor, so it must not be rewritten.
        if (node.type === "MethodDefinition" && node.kind === "constructor")
            return;
        const name = this.#propertyKey(node.key);
        if (name != null)
            state.edits.push({ start: node.key.start, end: node.key.end, text: "[" + this.#identifier(name) + "]" });
    }
    #parse(script, sourceType) {
        const tokens = [];
        const program = parse(script, {
            ranges: false,
            locations: false,
            sourceType,
            ecmaVersion: "latest",
            allowHashBang: true,
            checkPrivateFields: false,
            allowAwaitOutsideFunction: true,
            allowReturnOutsideFunction: true,
            onToken: tokens,
        });
        return { program, tokens };
    }
    rewrite(script) {
        // Prefer module parsing (webpack bundles are modules), but fall back to
        // script parsing for sloppy-mode-only syntax such as "with" statements
        // or legacy octal literals.
        let parsed;
        try {
            parsed = this.#parse(script, "module");
        }
        catch {
            parsed = this.#parse(script, "script");
        }
        const { program, tokens } = parsed;
        const tokenIndex = new Map();
        for (let i = 0; i < tokens.length; i++)
            tokenIndex.set(tokens[i].start, i);
        const state = { tokens, tokenIndex, edits: [] };
        this.#walk(program, { parent: null, key: null }, state);
        // Apply the edits from left to right. Ranges are guaranteed not to
        // overlap by construction; the check below catches any future mistake.
        state.edits.sort((a, b) => a.start - b.start || a.end - b.end);
        let out = "";
        let position = 0;
        for (const edit of state.edits) {
            if (edit.start < position)
                throw new Error("Overlapping string pool edits");
            out += script.slice(position, edit.start) + edit.text;
            position = edit.end;
        }
        return out + script.slice(position);
    }
}
