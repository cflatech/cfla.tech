import { globalStyle, layer } from "@vanilla-extract/css";
import { reset } from "./layers.css";

globalStyle("body", {
	"@layer": {
		[reset]: {
			margin: 0,
		},
	},
});

globalStyle("ol, ul, p, h1, h2, h3", {
	"@layer": {
		[reset]: {
			listStyle: "none",
			padding: 0,
			margin: 0,
		},
	},
});

globalStyle("a", {
	"@layer": {
		[reset]: {
		}
	}
})

