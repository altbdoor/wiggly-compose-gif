// oxlint-disable react/refs
// see https://github.com/floating-ui/floating-ui/discussions/3405#discussioncomment-14657647

import {
  arrow,
  autoUpdate,
  FloatingArrow,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  useFloating,
  useHover,
  useInteractions,
} from "@floating-ui/react";
import { useRef, useState } from "react";
import type { SubtitleEntry } from "./model";
import { useSubtitleStore } from "./util/subtitle-store";
import { DURATION_MAX, DURATION_MIN } from "./constants";

interface TimelineSubsObjectProps extends Pick<SubtitleEntry, "id" | "text" | "duration"> {
  size: number;
  isDragging: boolean;
}

export function TimelineSubsObject({
  id,
  text,
  duration,
  size,
  isDragging,
}: TimelineSubsObjectProps) {
  const removeSubtitle = useSubtitleStore((state) => state.removeSubtitle);
  const updateSubtitle = useSubtitleStore((state) => state.updateSubtitle);
  const [isOpen, setIsOpen] = useState(false);
  const arrowRef = useRef(null);

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setIsOpen,
    placement: "top-start",
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), shift({ padding: 8 }), arrow({ element: arrowRef })],
  });

  const hover = useHover(context, {
    handleClose: safePolygon(),
    delay: { open: 0, close: 200 },
  });

  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);

  return (
    <>
      <div
        className="timeline__item-object timeline__item-object--subs"
        style={{ width: duration * size }}
        ref={refs.setReference}
        {...getReferenceProps()}
      >
        <small>{text.trim() || "(blank)"}</small>
      </div>

      {isOpen && !isDragging && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{ ...floatingStyles, zIndex: 50 }}
            {...getFloatingProps()}
          >
            <div className="timeline__item-form">
              <div className="small">Text</div>
              <textarea
                name="text"
                className="form-control form-control-sm"
                defaultValue={text}
                cols={30}
                rows={4}
                onChange={(evt) => updateSubtitle({ id, text: evt.currentTarget.value })}
              ></textarea>

              <div className="small">Duration</div>
              <div className="input-group input-group-sm was-validated">
                <input
                  className="form-control text-center"
                  name="duration"
                  type="number"
                  min={DURATION_MIN}
                  max={DURATION_MAX}
                  step="any"
                  defaultValue={duration}
                  onChange={(evt) =>
                    updateSubtitle({ id, duration: Number(evt.currentTarget.value || "1") })
                  }
                />
                <span className="input-group-text">s</span>
              </div>

              <div className="timeline__item-form-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-danger ms-auto"
                  onClick={() => removeSubtitle(id)}
                >
                  &times;
                </button>
              </div>
            </div>
            <FloatingArrow ref={arrowRef} context={context} fill="var(--bs-secondary)" />
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
