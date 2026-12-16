import { createTheme } from "@vanilla-extract/css";

const main = "#b0c4de";
const base = "#708090";
const accent = "#00B5AD";
const surface = "white";

export const [themeClass, vars] = createTheme({
	color: {
		main,
		base,
		accent,
		surface,
		text: `color-mix(in srgb, ${base} 33%, black)`,
		mutedText: `color-mix(in srgb, ${base} 72%, black)`,
		primary: `color-mix(in srgb, ${accent} 60%, black)`,
		mutedSurface: `color-mix(in srgb, ${main} 15%, ${surface})`,
		accentSurface: `color-mix(in srgb, ${accent} 8%, ${surface})`,
		border: `color-mix(in srgb, ${main} 60%, ${surface})`,
		error: {
			background: "#fff3f1",
			text: "#852820",
		},
	},
});
