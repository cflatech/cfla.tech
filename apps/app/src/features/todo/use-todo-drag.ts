import {
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useRef,
	useState,
} from "react";

type Placement = "before" | "after";
type DragPreview = { source: number; insertion: number | null };

const dragThreshold = 5;
const scrollEdge = 72;

function insertionAt(list: HTMLOListElement, x: number, y: number) {
	const bounds = list.getBoundingClientRect();
	if (
		x < bounds.left ||
		x > bounds.right ||
		y < bounds.top ||
		y > bounds.bottom
	) {
		return null;
	}

	for (const [index, row] of Array.from(list.children).entries()) {
		const { top, height } = row.getBoundingClientRect();
		if (y < top + height / 2) return index;
	}
	return list.children.length;
}

export function useTodoDrag(
	items: readonly { id: string }[],
	pending: boolean,
	onMove: (id: string, anchorId: string, placement: Placement) => void,
) {
	const listRef = useRef<HTMLOListElement>(null);
	const session = useRef<{ items: typeof items; cancel: () => void } | null>(
		null,
	);
	const [preview, setPreview] = useState<DragPreview | null>(null);

	useEffect(() => {
		const drag = session.current;
		if (drag && (pending || drag.items !== items)) drag.cancel();
	}, [items, pending]);
	useEffect(() => () => session.current?.cancel(), []);

	function start(event: ReactPointerEvent<HTMLButtonElement>, source: number) {
		const list = listRef.current;
		if (
			!list ||
			pending ||
			session.current ||
			!event.isPrimary ||
			event.button !== 0
		) {
			return;
		}

		event.preventDefault();
		const handle: HTMLButtonElement = event.currentTarget;
		const { pointerId, clientY: startY } = event;
		if (event.pointerType === "mouse") handle.setPointerCapture(pointerId);
		const listeners = new AbortController();
		const options = { signal: listeners.signal };
		let x = event.clientX;
		let y = startY;
		let dragging = false;
		let previousInsertion: number | null | undefined;
		let frame = 0;

		const target = () => {
			const insertion = insertionAt(list, x, y);
			return insertion === source || insertion === source + 1
				? null
				: insertion;
		};

		function updatePreview() {
			if (!dragging) return;
			const insertion = target();
			if (insertion === previousInsertion) return;
			previousInsertion = insertion;
			setPreview({ source, insertion });
		}

		const scrollNearEdge = () => {
			frame = 0;
			const bounds = list.getBoundingClientRect();
			if (
				x < bounds.left ||
				x > bounds.right ||
				y < 0 ||
				y > window.innerHeight
			)
				return;

			let distance = 0;
			if (y < scrollEdge && bounds.top < 0) {
				distance = y - scrollEdge;
			} else if (
				y > window.innerHeight - scrollEdge &&
				bounds.bottom > window.innerHeight
			) {
				distance = y - (window.innerHeight - scrollEdge);
			}
			if (distance === 0) return;

			const before = window.scrollY;
			window.scrollBy({ top: distance / 5, behavior: "instant" });
			if (window.scrollY !== before)
				frame = window.requestAnimationFrame(scrollNearEdge);
		};

		const cancel = () => {
			listeners.abort();
			window.cancelAnimationFrame(frame);
			if (handle.hasPointerCapture(pointerId))
				handle.releasePointerCapture(pointerId);
			session.current = null;
			setPreview(null);
		};

		session.current = { items, cancel };
		window.addEventListener(
			"pointermove",
			(event) => {
				if (event.pointerId !== pointerId) return;
				if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
					cancel();
					return;
				}
				x = event.clientX;
				y = event.clientY;
				if (!dragging && Math.abs(y - startY) < dragThreshold) return;
				dragging = true;
				updatePreview();
				if (!frame) frame = window.requestAnimationFrame(scrollNearEdge);
			},
			options,
		);
		window.addEventListener(
			"pointerup",
			(event) => {
				if (event.pointerId !== pointerId) return;
				x = event.clientX;
				y = event.clientY;
				const insertion = dragging ? target() : null;
				cancel();
				if (insertion === null) return;
				if (insertion < source) {
					onMove(items[source].id, items[insertion].id, "before");
				} else {
					onMove(items[source].id, items[insertion - 1].id, "after");
				}
			},
			options,
		);
		window.addEventListener(
			"pointercancel",
			(event) => {
				if (event.pointerId === pointerId) cancel();
			},
			options,
		);
		handle.addEventListener(
			"lostpointercapture",
			(event) => {
				if (event.pointerId === pointerId) cancel();
			},
			options,
		);
		window.addEventListener("scroll", updatePreview, options);
		window.addEventListener("blur", cancel, options);
		window.addEventListener(
			"keydown",
			(event) => {
				if (event.key !== "Escape") return;
				event.preventDefault();
				event.stopPropagation();
				cancel();
			},
			{ ...options, capture: true },
		);
	}

	return { listRef, preview, start };
}
