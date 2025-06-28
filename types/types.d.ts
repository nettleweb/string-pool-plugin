import webpack from "webpack";

export function uniqueId(n: number): string;

export interface StringPoolPlugin {
	apply(compiler: webpack.Compiler): void;
}
export const StringPoolPlugin: {
	new(): StringPoolPlugin;
	readonly prototype: StringPoolPlugin;
};

export default StringPoolPlugin;