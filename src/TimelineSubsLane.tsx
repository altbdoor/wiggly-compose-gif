import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { TimelineSubsObject } from "./TimelineSubsObject";
import { useSubtitleStore } from "./util/subtitle-store";

interface TimelineSubsLaneProps {
  size: number;
}

export function TimelineSubsLane({ size }: TimelineSubsLaneProps) {
  const subtitles = useSubtitleStore((state) => state.subtitles);
  const moveSubtitle = useSubtitleStore((state) => state.moveSubtitle);
  const appendSubtitles = useSubtitleStore((state) => state.appendSubtitles);

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) {
      return;
    }
    if (result.destination.index === result.source.index) {
      return;
    }
    moveSubtitle(result.source.index, result.destination.index);
  };

  const addSubtitle = () => {
    appendSubtitles([
      {
        id: crypto.randomUUID(),
        text: "",
        duration: 1,
      },
    ]);
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <Droppable droppableId="timeline-subtitles" direction="horizontal">
        {(dropProv) => (
          <div className="timeline__items" ref={dropProv.innerRef} {...dropProv.droppableProps}>
            {subtitles.map((item, idx) => (
              <Draggable key={item.id} draggableId={item.id} index={idx}>
                {(dragProv, snapshot) => (
                  <div
                    className={
                      "timeline__item " + (snapshot.isDragging ? "timeline__item--dragging" : "")
                    }
                    ref={dragProv.innerRef}
                    {...dragProv.draggableProps}
                    {...dragProv.dragHandleProps}
                  >
                    <TimelineSubsObject
                      id={item.id}
                      text={item.text}
                      duration={item.duration}
                      size={size}
                      isDragging={snapshot.isDragging && !snapshot.isDropAnimating}
                      key={
                        item.id +
                        String(snapshot.isDragging) +
                        String(snapshot.isDropAnimating) +
                        idx
                      }
                    />
                  </div>
                )}
              </Draggable>
            ))}
            {dropProv.placeholder}

            <div className="timeline__item">
              <button type="button" className="btn btn-sm btn-secondary" onClick={addSubtitle}>
                + Add subs
              </button>
            </div>
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}
