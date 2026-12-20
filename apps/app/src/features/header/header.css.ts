import { style } from "@vanilla-extract/css";
import { header as headerLayer } from "../../styles/layers.css";
import { vars } from "../../styles/theme.css";
import { zIndex } from "../../styles/z-index";



export const headerOutside = style({
    "@layer": {
        [headerLayer]: {
            position: "sticky",
            top: 0,
            zIndex: zIndex.header,
            backgroundColor: "Canvas",
            background: vars.color.main,
            display: "flex",
            justifyContent: "center",
        },
    },
});

export const logo = style({
    width: "9rem",
    maxWidth: "100%",
    height: "auto",
});

export const header = style({
    alignItems: "center",
    boxSizing: "border-box",
    minHeight: "3rem",
    padding: "0.25rem 0.5rem",
    width: "100%",
    maxWidth: "64rem",
    display: "flex",
    flexWrap: "wrap",
    gap: "0.25rem 0.5rem",
    overflowWrap: "anywhere",
    justifyContent: "space-between"
})

export const headerList = style({
    display: "flex",
    flexWrap: "wrap",
    listStyle: "none",
    justifyContent: "flex-start",
    gap: "0.25rem 1rem",
});

export const headerListItem = style({
    fontSize: "1rem"
});

export const headerListItemLink = style({
    textDecoration: "none",
    color: vars.color.text,
    fontWeight: "bold"
})
