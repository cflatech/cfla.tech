import { style } from "@vanilla-extract/css";
import { header as headerLayer } from "../../styles/layers.css";
import { vars } from "../../styles/theme.css";



export const headerOutside = style({
    "@layer": {
        [headerLayer]: {
            position: "sticky",
            top: 0,
            backgroundColor: "Canvas",
            height: "3rem",
            background: vars.color.main,
            display: "flex",
            justifyContent: "center",
        },
    },
});

export const logo = style({
    fontWeight: "bold",
    fontSize: "1.5rem"
})

export const header = style({
    alignItems: "center",
    height: "100%",
    paddingLeft: "0.5rem",
    paddingRight: "0.5rem",
    width: "100%",
    maxWidth: "64rem",
    display: "flex",
    justifyContent: "space-between"
})

export const headerList = style({
    display: "flex",
    listStyle: "none",
    justifyContent: "flex-start",
    gap: "1rem",
});

export const headerListItem = style({
    fontSize: "1rem"
});

export const headerListItemLink = style({
    textDecoration: "none",
    color: "black",
    fontWeight: "bold"
})
