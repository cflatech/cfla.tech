import { globalStyle } from "@vanilla-extract/css";
import { reset } from "./layers.css";

globalStyle("body", {
    "@layer": {
        [reset]: { margin: 0 },
    },
});