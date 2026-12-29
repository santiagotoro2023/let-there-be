import {
  Accessibility,
  PointerActivationConstraints,
  PointerSensor,
  type Sensors,
} from '@dnd-kit/dom'
import { DragDropProvider } from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import { useLayoutEffect, useRef, type RefObject } from 'react'

export interface SortingProps {
  /** Holds the elements. Each has its id in `data-sort`, and may hold a `data-sort-handle`. */
  list: RefObject<HTMLElement | null>
  /** In the order in which they stand. */
  ids: readonly string[]
  onMove: (from: number, to: number) => void
}

// By default, nothing starts on a link. Here it does after a few pixels, so that a click stays a click.
const wholeElement: Sensors = [
  PointerSensor.configure({
    activationConstraints: [new PointerActivationConstraints.Distance({ value: 6 })],
    preventActivation: () => false,
  }),
]

function Item({ id, index, list }: { id: string; index: number; list: SortingProps['list'] }) {
  const element = useRef<Element | null>(null)
  const handle = useRef<Element | null>(null)
  useLayoutEffect(() => {
    element.current = list.current?.querySelector(`[data-sort="${CSS.escape(id)}"]`) ?? null
    handle.current = element.current?.querySelector('[data-sort-handle]') ?? null
  }, [id, list])
  useSortable({ id, index, element, handle, sensors: wholeElement })
  return null
}

/**
 * Makes elements movable that stand elsewhere on the page, and draws nothing itself. So the library
 * can be loaded when somebody is about to drag, without building the elements again.
 */
export function Sorting({ list, ids, onMove }: SortingProps) {
  return (
    <DragDropProvider
      // It speaks English only and makes a button out of every element. The menus do the same as
      // dragging for the keyboard and for steady hands.
      plugins={(defaults) => defaults.filter((plugin) => plugin !== Accessibility)}
      onDragEnd={({ canceled, operation: { source } }) => {
        if (canceled || !isSortable(source) || source.initialIndex === source.index) return
        onMove(source.initialIndex, source.index)
      }}
    >
      {ids.map((id, index) => (
        <Item key={id} id={id} index={index} list={list} />
      ))}
    </DragDropProvider>
  )
}
