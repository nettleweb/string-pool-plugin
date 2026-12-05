import Rewriter from "./rewriter.js";
export default class StringPoolPlugin {
    apply(compiler) {
        compiler.hooks.thisCompilation.tap("StringPoolPlugin", (compilation) => {
            compilation.hooks.processAssets.tap("StringPoolPlugin", (assets) => {
                const files = Object.keys(assets);
                const ctx = new Rewriter();
                for (const file of files) {
                    if (file.endsWith(".js") || file.endsWith(".ts")) {
                        const source = assets[file].buffer().toString("utf-8").trim();
                        if (source.length > 0)
                            assets[file] = new compiler.webpack.sources.RawSource(ctx.rewrite(source), true);
                    }
                }
                if (ctx.map.size > 0) {
                    const data = "const\n" + Array.from(ctx.map, ([v, k]) => k + "=" + JSON.stringify(v)).join(",\n") + ";\n\n";
                    const injected = new Set();
                    for (const entry of compilation.entrypoints.values()) {
                        const c = entry.getRuntimeChunk() || entry.getEntrypointChunk();
                        for (const file of c.files) {
                            if (file.endsWith(".js")) {
                                if (!injected.has(file)) {
                                    injected.add(file);
                                    assets[file] = new compiler.webpack.sources.ConcatSource(data, assets[file] || "");
                                }
                                break;
                            }
                        }
                    }
                }
            });
        });
    }
}
