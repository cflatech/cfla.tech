// apps/app/src/styles/base.css.ts
import { globalStyle } from "@vanilla-extract/css";
import { base } from "./layers.css";

globalStyle("body", {
    "@layer": {
        [base]: {
        },
    },
});