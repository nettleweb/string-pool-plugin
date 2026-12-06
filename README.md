# String Pool Plugin
A simple string pool deduplicate plugin for webpack. It rewrites the script after bundling to replace inline string literals, template strings, property names and property accesses with references to a shared string pool. This helps to reduce the bundle size by keeping duplicated strings as variables after minifying.

The rewriter parses the latest ECMAScript syntax and edits only the parts that need to change, so the original formatting is preserved and no unnecessary parentheses are introduced.

Note: This plugin should be combined with another minifier, otherwise you may experience a significant increase in bundle file size.

## Example Usage
`webpack.config.js`:
```javascript
import TerserPlugin from "terser-webpack-plugin";
import StringPoolPlugin from "string-pool-plugin";

/**
 * @type {import("webpack").Configuration}
 */
const config = {
	mode: "production",
	entry: "./main.ts", // replace with your own entry file
	cache: true,
	output: {
		// specify the output file here
	},
	performance: { hints: false },
	optimization: {
		minimize: true,
		minimizer: [
			new TerserPlugin(), // It is important to combine with another minifier, otherwise bundle might become larger
			new StringPoolPlugin() // apply the string pool plugin
		],

		// other optimization flags can be added
	}
};

export default config;
```

## Install
```
npm install string-pool-plugin@latest
```

## License
This repository is licensed under the MIT License. You are free to modify or redistribute this project under the terms stated in `LICENSE.md`.
