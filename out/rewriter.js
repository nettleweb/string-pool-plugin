import { parse } from "acorn";
import id from "./id.js";
export default class Rewriter {
    #prefix = "_$S" + (Math.floor(Date.now() / 1000) % 10).toString(36);
    #script = "";
    #counter = 0;
    #stringMap = new Map();
    get map() {
        return this.#stringMap;
    }
    #rewriteClass({ id, body: { body }, superClass }) {
        let out = "class ";
        if (id != null)
            out += id.name;
        if (superClass != null)
            out += " extends " + this.#rewriteExpression(superClass);
        return out + "{\n" + body.map((e) => {
            switch (e.type) {
                case "StaticBlock":
                    return "static{\n" + this.#rewrite(e.body) + "\n}";
                case "MethodDefinition":
                    return this.#rewriteClassMethod(e);
                default:
                    return this.#rewriteClassProperty(e);
            }
        }).join("\n") + "\n}";
    }
    #rewriteVariable(e) {
        return e.kind + " " + e.declarations.map(({ id, init }) => this.#rewritePattern(id) + (init == null ? "" :
            "=" + this.#rewriteExpression(init))).join(",");
    }
    #rewriteFunction(e, arrow) {
        const { id, body } = e;
        const params = "(" + e.params.map((e) => this.#rewritePattern(e)).join(",") + ")";
        return (e.async ? "async " : "") + (arrow ? params + "=>" : (e.generator ? "function*" : "function ") + (id == null ? "" : id.name) + params) +
            (body.type === "BlockStatement" ? this.#rewriteBlock(body) : this.#rewriteExpression(body));
    }
    #rewriteClassMethod({ key, kind, value: { body, params, async, generator }, static: _, computed }) {
        let out = _ ? "static " : "";
        if (async)
            out += "async ";
        if (generator)
            out += "*";
        if (kind !== "method" && kind !== "constructor")
            out += kind + " ";
        return out + (key.type === "Literal" ? "[" + this.#rewriteLiteral(key) + "]" : computed ? "[" + this.#rewriteExpression(key) + "]" :
            this.#rewriteExpression(key)) + "(" + params.map((e) => this.#rewritePattern(e)).join(",") + ")" + this.#rewriteBlock(body);
    }
    #rewriteClassProperty({ key, value, static: _, computed }) {
        return (_ ? "static " : "") + (key.type === "Literal" ? "[" + this.#rewriteLiteral(key) + "]" : computed ? "[" + this.#rewriteExpression(key) +
            "]" : this.#rewriteExpression(key)) + (value == null ? ";" : "=" + this.#rewriteExpression(value) + ";");
    }
    #rewriteBlock(e) {
        return "{\n" + this.#rewrite(e.body) + "\n}";
    }
    #rewriteImport({ source, options }) {
        let out = "import(" + this.#rewriteExpression(source);
        if (options != null)
            out += "," + this.#rewriteExpression(options);
        return out + ")";
    }
    #rewriteLiteral({ value, start, end }) {
        if (typeof value === "string") {
            const map = this.#stringMap;
            let key = map.get(value);
            if (key == null)
                map.set(value, key = this.#prefix + id(this.#counter++));
            return key;
        }
        else
            return this.#script.slice(start, end);
    }
    #rewritePattern(e) {
        switch (e.type) {
            case "AssignmentPattern":
                return this.#rewritePattern(e.left) + "=" + this.#rewriteExpression(e.right);
            case "MemberExpression":
                return this.#rewriteMemeber(e);
            case "ObjectPattern":
                return "{" + e.properties.map((e) => e.type === "Property" ? this.#rewriteProperty2(e) : "..." + this.#rewritePattern(e.argument)).join(",") + "}";
            case "ArrayPattern":
                return "[" + e.elements.map((e) => e == null ? "" : this.#rewritePattern(e)).join(",") + "]";
            case "RestElement":
                return "..." + this.#rewritePattern(e.argument);
            default:
                return this.#script.slice(e.start, e.end);
        }
    }
    #rewriteMemeber({ object, property, computed, optional }) {
        return this.#rewriteExpression(object) + (optional ? "?." : "") + (property.type === "Literal" ? "[" + this.#rewriteLiteral(property) + "]" : computed ? "[" +
            this.#rewriteExpression(property) + "]" : (optional ? "" : ".") + this.#rewriteExpression(property));
    }
    #rewriteProperty({ key, kind, value, method, computed }) {
        const prop = (key.type === "Literal" ? "[" + this.#rewriteLiteral(key) + "]" : computed ? "[" + this.#rewriteExpression(key) + "]" : this.#rewriteExpression(key));
        if ((kind !== "init" || method) && value.type === "FunctionExpression") {
            return (value.async ? "async " : "") + (value.generator ? "*" : "") + (kind === "init" ? "" : kind + " ") + prop + "(" + value.params.map((e) => this.#rewritePattern(e)).join(",") + ")" + this.#rewriteBlock(value.body);
        }
        else
            return prop + ":" + this.#rewriteExpression(value);
    }
    #rewriteProperty2({ key, value, computed }) {
        return (key.type === "Literal" ? "[" + this.#rewriteLiteral(key) + "]" : computed ? "[" + this.#rewriteExpression(key) + "]" :
            this.#rewriteExpression(key)) + ":" + this.#rewritePattern(value);
    }
    #rewriteExpression(e) {
        switch (e.type) {
            case "Literal":
                return this.#rewriteLiteral(e);
            case "NewExpression":
                return "(new " + this.#rewriteExpression(e.callee) + "(" + e.arguments.map((e) => e.type === "SpreadElement" ?
                    "..." + this.#rewriteExpression(e.argument) : this.#rewriteExpression(e)).join(",") + "))";
            case "CallExpression":
                return (e.optional ? "?." : "") + this.#rewriteExpression(e.callee) + "(" + e.arguments.map((e) => e.type === "SpreadElement" ? "..." +
                    this.#rewriteExpression(e.argument) : this.#rewriteExpression(e)).join(",") + ")";
            case "AwaitExpression":
                return "(await " + this.#rewriteExpression(e.argument) + ")";
            case "ChainExpression":
                return this.#rewriteExpression(e.expression);
            case "YieldExpression": {
                const j = e.argument;
                return j == null ? "(yield)" : "(yield " + this.#rewriteExpression(j) + ")";
            }
            case "ClassExpression":
                return this.#rewriteClass(e);
            case "ArrayExpression":
                return "([" + e.elements.map((e) => e == null ? "" : e.type === "SpreadElement" ? "..." +
                    this.#rewriteExpression(e.argument) : this.#rewriteExpression(e)).join(",") + "])";
            case "ObjectExpression":
                return "({" + e.properties.map((e) => e.type === "Property" ? this.#rewriteProperty(e) : "..." +
                    this.#rewriteExpression(e.argument)).join(",") + "})";
            case "BinaryExpression":
                return "(" + this.#rewriteExpression(e.left) + " " + e.operator + " " + this.#rewriteExpression(e.right) + ")";
            case "UnaryExpression":
            case "UpdateExpression":
                return "(" + (e.prefix ? e.operator + " " + this.#rewriteExpression(e.argument) : this.#rewriteExpression(e.argument) + e.operator) + ")";
            case "ImportExpression":
                return this.#rewriteImport(e);
            case "MemberExpression":
                return this.#rewriteMemeber(e);
            case "LogicalExpression":
                return "(" + this.#rewriteExpression(e.left) + e.operator + this.#rewriteExpression(e.right) + ")";
            case "FunctionExpression":
                return "(" + this.#rewriteFunction(e, false) + ")";
            case "SequenceExpression":
                return "(" + e.expressions.map((e) => this.#rewriteExpression(e)).join(",") + ")";
            case "AssignmentExpression":
                return "(" + this.#rewritePattern(e.left) + e.operator + this.#rewriteExpression(e.right) + ")";
            case "ConditionalExpression":
                return "(" + this.#rewriteExpression(e.test) + "?" + this.#rewriteExpression(e.consequent) + ":" + this.#rewriteExpression(e.alternate) + ")";
            case "ArrowFunctionExpression":
                return "(" + this.#rewriteFunction(e, true) + ")";
            case "ParenthesizedExpression":
                return "(" + this.#rewriteExpression(e.expression) + ")";
            default:
                return this.#script.slice(e.start, e.end); // no rewrite
        }
    }
    #rewriteIf({ test, consequent, alternate }) {
        let out = "if(" + this.#rewriteExpression(test) + ")\n" + this.#rewriteStatement(consequent);
        if (alternate != null)
            out += "\nelse\n" + this.#rewriteStatement(alternate);
        return out;
    }
    #rewriteTry({ block, handler, finalizer }) {
        let out = "try" + this.#rewriteBlock(block);
        if (handler != null) {
            const p = handler.param;
            out += (p == null ? "catch" : "catch(" + this.#rewritePattern(p) + ")") + this.#rewriteBlock(handler.body);
        }
        if (finalizer != null)
            out += "finally" + this.#rewriteBlock(finalizer);
        return out;
    }
    #rewriteFor({ body, init, test, update }) {
        let out = "for(";
        if (init != null)
            out += init.type === "VariableDeclaration" ? this.#rewriteVariable(init) : this.#rewriteExpression(init);
        out += ";";
        if (test != null)
            out += this.#rewriteExpression(test);
        out += ";";
        if (update != null)
            out += this.#rewriteExpression(update);
        return out + ")\n" + this.#rewriteStatement(body);
    }
    #rewriteLeft(e) {
        return e.type === "VariableDeclaration" ? this.#rewriteVariable(e) : this.#rewritePattern(e);
    }
    #rewriteReturn({ argument }) {
        return argument == null ? "return;" : "return " + this.#rewriteExpression(argument) + ";";
    }
    #rewriteStatement(e) {
        switch (e.type) {
            case "IfStatement":
                return this.#rewriteIf(e);
            case "TryStatement":
                return this.#rewriteTry(e);
            case "ForStatement":
                return this.#rewriteFor(e);
            case "WithStatement":
                return "with(" + this.#rewriteExpression(e.object) + ")\n" + this.#rewriteStatement(e.body);
            case "ForInStatement":
                return "for(" + this.#rewriteLeft(e.left) + " in " + this.#rewriteExpression(e.right) + ")\n" + this.#rewriteStatement(e.body);
            case "ForOfStatement":
                return (e.await ? "for await(" : "for(") + this.#rewriteLeft(e.left) + " of " + this.#rewriteExpression(e.right) + ")\n" + this.#rewriteStatement(e.body);
            case "WhileStatement":
                return "while(" + this.#rewriteExpression(e.test) + ")\n" + this.#rewriteStatement(e.body);
            case "BlockStatement":
                return this.#rewriteBlock(e);
            case "ThrowStatement":
                return "throw " + this.#rewriteExpression(e.argument) + ";";
            case "ReturnStatement":
                return this.#rewriteReturn(e);
            case "SwitchStatement":
                return "switch(" + this.#rewriteExpression(e.discriminant) + "){\n" + e.cases.map(({ test, consequent }) => (test == null ?
                    "default:\n" : "case " + this.#rewriteExpression(test) + ":\n") + this.#rewrite(consequent)).join("\n") + "\n}";
            case "DoWhileStatement":
                return "do " + this.#rewriteStatement(e.body) + "\nwhile(" + this.#rewriteExpression(e.test) + ");";
            case "LabeledStatement":
                return e.label.name + ":\n" + this.#rewriteStatement(e.body);
            case "ClassDeclaration":
                return this.#rewriteClass(e);
            case "ExpressionStatement":
                return this.#rewriteExpression(e.expression) + ";";
            case "VariableDeclaration":
                return this.#rewriteVariable(e) + ";";
            case "FunctionDeclaration":
                return this.#rewriteFunction(e, false);
            default:
                return this.#script.slice(e.start, e.end); // no rewrite
        }
    }
    #rewrite(statements) {
        return statements.map((e) => this.#rewriteStatement(e)).join("\n");
    }
    rewrite(script) {
        this.#script = script;
        return this.#rewrite(parse(script, {
            ranges: false,
            locations: false,
            sourceType: "module",
            ecmaVersion: 2022,
            allowHashBang: true,
            checkPrivateFields: false,
            allowAwaitOutsideFunction: true,
            allowReturnOutsideFunction: true,
        }).body);
    }
}
