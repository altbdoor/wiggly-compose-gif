import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { TimelineQueueObject } from "./TimelineQueueObject";
import { useQueueStore } from "./util/queue-store";

interface TimelineQueueLaneProps {
  size: number;
}

export function TimelineQueueLane({ size }: TimelineQueueLaneProps) {
  const queue = useQueueStore((state) => state.queue);
  const moveQueue = useQueueStore((state) => state.moveQueue);

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) {
      return;
    }

    if (result.destination.index === result.source.index) {
      return;
    }

    moveQueue(result.source.index, result.destination.index);
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <Droppable droppableId="timeline-items" direction="horizontal">
        {(dropProv) => (
          <div className="timeline__items" ref={dropProv.innerRef} {...dropProv.droppableProps}>
            {queue.map((item, idx) => (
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
                    <TimelineQueueObject
                      id={item.id}
                      previewUrl={item.previewUrl}
                      speed={item.speed}
                      duration={item.duration}
                      size={size}
                      isDragging={snapshot.isDragging && !snapshot.isDropAnimating}
                      // complex key to reset drag/float states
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
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}
