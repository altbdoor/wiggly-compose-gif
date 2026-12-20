import { useEffect, useMemo, useRef, type WheelEventHandler } from "react";
import { TimelineDial } from "./TimelineDial";
import { TimelineQueueLane } from "./TimelineQueueLane";
import { TimelineSubsLane } from "./TimelineSubsLane";
import { useQueueStore } from "./util/queue-store";

export function Timeline() {
  const size = 80;

  const queue = useQueueStore((state) => state.queue);
  const timelineRef = useRef<HTMLDivElement>(null);

  const timeSpans = useMemo(() => {
    const totalDuration = queue.reduce((acc, val) => acc + val.duration, 0);
    const adjustedDuration = Math.max(Math.ceil(totalDuration + 2), 21);

    return Array.from({ length: adjustedDuration }, (_, idx) => (
      <span key={idx}>{String(idx).padStart(2, "0")}</span>
    ));
  }, [queue]);

  const translateScroll: WheelEventHandler<HTMLDivElement> = (evt) => {
    if (evt.shiftKey || evt.ctrlKey) {
      return;
    }

    if (evt.deltaY !== 0) {
      // evt.preventDefault();
      const parent = evt.currentTarget.closest(".timeline");
      if (parent) {
        parent.scrollLeft += evt.deltaY;
      }
    }
  };

  useEffect(() => {
    if (!timelineRef.current) {
      return;
    }

    timelineRef.current.style.setProperty("--second-width", `${size}px`);
  }, [size]);

  return (
    <div className="timeline" ref={timelineRef} onWheel={translateScroll}>
      <TimelineDial size={size} />

      <div className="timeline__ruler">{timeSpans}</div>

      <TimelineQueueLane size={size} />
      <TimelineSubsLane size={size} />
    </div>
  );
}
