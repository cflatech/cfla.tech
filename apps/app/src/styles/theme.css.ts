import { createTheme } from "@vanilla-extract/css";

export const [themeClass, vars] = createTheme({
	color: {
		main: "#b0c4de",
		base: "#708090",
		accent: "#00B5AD",
	},
});
