export const en = {
  home: {
    title: 'Home',
    allWell: 'Everything is running.',
    empty: 'Your apps will show up here. Install one, or connect one you already have.',
  },
  shell: {
    navigation: 'Main navigation',
    skip: 'Skip to the page',
    more: 'More',
    showPanel: 'Show list',
    hidePanel: 'Hide list',
    panelWidth: 'Width of the list',
  },
  ui: {
    actions: 'Actions',
    actionsFor: 'Actions for {{name}}',
    cancel: 'Cancel',
    clearSearch: 'Clear search',
    close: 'Close',
    earlier: 'Move forward',
    later: 'Move back',
    less: 'Less',
    loading: 'Loading',
    more: 'More',
    movedTo: '{{name}} is now number {{place}} of {{count}}.',
    moveIt: 'Move {{name}}',
    newest: 'Jump to newest',
    noMatch: 'Nothing matches.',
    notMeasured: 'No value',
    remove: 'Remove',
    selectAll: 'Select all',
    settings: 'Settings',
    showOptions: 'Show options',
    size: 'Size',
    sizeOf: '{{w}} wide, {{h}} high',
    undo: 'Undo',
  },
} as const

type Texts<T> = { [K in keyof T]: T[K] extends string ? string : Texts<T[K]> }
/** The shape every language must have. A missing or extra key does not compile. */
export type Messages = Texts<typeof en>
