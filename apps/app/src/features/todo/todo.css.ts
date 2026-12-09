import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../styles/theme.css";

const ink = "#142638";
const muted = "#486072";
const border = "#cfdae4";
const primary = "#234964";

export const page = style({
	fontFamily: "system-ui, sans-serif",
	color: ink,
	lineHeight: 1.55,
	paddingBlock: "1rem 3rem",
	width: "100%",
});

export const pageHeading = style({
	marginBottom: "1.25rem",
});
globalStyle(`.${pageHeading} h1`, {
	fontSize: "2.25rem",
	lineHeight: 1.2,
	marginBottom: "0.375rem",
});
globalStyle(`.${pageHeading} p`, { color: muted, fontSize: "0.875rem" });

export const columns = style({
	display: "grid",
	gap: "1rem",
	alignItems: "start",
	"@media": {
		"screen and (min-width: 48rem)": {
			gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
		},
	},
});

export const panel = style({
	minWidth: 0,
	background: "#f4f7fb",
	border: `1px solid ${border}`,
	borderRadius: "0.875rem",
	padding: "1rem",
});

export const todayPanel = style([
	panel,
	{ background: "#eef8f6", borderColor: "#b8d9d2" },
]);

export const panelHeading = style({
	display: "flex",
	flexWrap: "wrap",
	alignItems: "baseline",
	justifyContent: "space-between",
	gap: "0.25rem 0.75rem",
	marginBottom: "0.875rem",
});
globalStyle(`.${panelHeading} h2`, { fontSize: "1.125rem" });
globalStyle(`.${panelHeading} span`, { color: muted, fontSize: "0.875rem" });

export const form = style({
	display: "grid",
	gap: "0.375rem",
	marginBottom: "0.875rem",
	fontSize: "0.875rem",
	fontWeight: 600,
});

export const formControls = style({
	display: "grid",
	gridTemplateColumns: "minmax(0, 1fr) auto",
	gap: "0.5rem",
});

export const input = style({
	minWidth: 0,
	border: "1px solid #8095a8",
	borderRadius: "0.5rem",
	background: "white",
	color: ink,
	font: "inherit",
	fontSize: "1rem",
	fontWeight: 400,
	padding: "0.5rem 0.75rem",
	":focus-visible": { outline: `2px solid ${primary}`, outlineOffset: 2 },
});

const button = style({
	font: "inherit",
	fontWeight: 600,
	border: "1px solid transparent",
	borderRadius: "0.5rem",
	cursor: "pointer",
	":focus-visible": { outline: `2px solid ${primary}`, outlineOffset: 2 },
	":disabled": { cursor: "default", opacity: 0.45 },
});

export const addButton = style([
	button,
	{
		background: primary,
		color: "white",
		padding: "0.5rem 0.875rem",
		selectors: { "&:hover:enabled": { background: ink } },
	},
]);

export const list = style({ display: "grid", gap: "0.5rem" });

export const row = style({
	display: "grid",
	gap: "0.375rem",
	border: `1px solid ${border}`,
	borderRadius: "0.625rem",
	background: "white",
	padding: "0.75rem",
});

export const taskLabel = style({
	display: "flex",
	alignItems: "start",
	gap: "0.625rem",
	cursor: "pointer",
});

export const checkbox = style({
	flex: "none",
	width: "1.125rem",
	height: "1.125rem",
	margin: "0.2rem 0 0",
	accentColor: primary,
	cursor: "inherit",
	":focus-visible": { outline: `2px solid ${primary}`, outlineOffset: 2 },
});

export const taskTitle = style({
	fontWeight: 650,
	overflowWrap: "anywhere",
	selectors: {
		"input:checked + &": { color: muted, textDecoration: "line-through" },
	},
});

export const dates = style({
	display: "flex",
	flexWrap: "wrap",
	gap: "0.125rem 0.875rem",
	margin: 0,
	color: muted,
	fontSize: "0.75rem",
	fontVariantNumeric: "tabular-nums",
});
globalStyle(`.${dates} div`, {
	display: "flex",
	flexWrap: "wrap",
	gap: "0 0.375rem",
});
globalStyle(`.${dates} dt`, { fontWeight: 600 });
globalStyle(`.${dates} dd`, { margin: 0 });

export const actions = style({
	display: "flex",
	flexWrap: "wrap",
	gap: "0.375rem",
	marginTop: "0.25rem",
});

export const actionButton = style([
	button,
	{
		minWidth: "2rem",
		minHeight: "2rem",
		padding: "0.25rem 0.5rem",
		fontSize: "0.8125rem",
		color: primary,
		background: "white",
		borderColor: border,
		selectors: { "&:hover:enabled": { borderColor: primary } },
	},
]);

export const selectButton = style([
	actionButton,
	{ background: "#e9f0fc", borderColor: vars.color.main },
]);

export const empty = style({
	border: `1px dashed ${border}`,
	borderRadius: "0.625rem",
	padding: "0.875rem",
	color: muted,
	fontSize: "0.875rem",
});

export const archive = style([
	panel,
	{ marginTop: "1rem", background: "white" },
]);

export const archiveHeading = style({
	fontWeight: 700,
	cursor: "pointer",
	":focus-visible": { outline: `2px solid ${primary}`, outlineOffset: 3 },
	selectors: {
		"details[open] > &": { marginBottom: "0.875rem" },
	},
});
globalStyle(`.${archiveHeading} span`, {
	marginInlineStart: "0.5rem",
	color: muted,
	fontSize: "0.875rem",
});

export const error = style({
	marginBottom: "1rem",
	border: "1px solid #e7b2a9",
	borderRadius: "0.5rem",
	padding: "0.625rem 0.875rem",
	background: "#fff3f1",
	color: "#852820",
});
