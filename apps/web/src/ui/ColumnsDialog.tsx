import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton } from './Button'
import { Switch } from './Choice'
import { isShown, show, type Arrangement } from './columns'
import { Dialog } from './Dialog'
import { Row } from './Row'
import { Select } from './Select'
import { Sorting } from './Sorting'
import styles from './Table.module.css'

/** Enough to choose from without a mouse. With one, the edge of a column can be dragged. */
const widths = [120, 200, 320]
const automatic = 'auto'

export interface ColumnsProps {
  open: boolean
  onClose: () => void
  /** In the order in which they stand, also the hidden ones. */
  columns: readonly { id: string; header: string; extra?: boolean }[]
  value: Arrangement
  onChange: (next: Arrangement) => void
}

/** Which columns a table shows, in which order and how wide. */
export function ColumnsDialog({ open, onClose, columns, value, onChange }: ColumnsProps) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  const own = value.widths ?? {}
  const move = (from: number, to: number) => {
    const ids = columns.map(({ id }) => id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    onChange({ ...value, order: ids.slice(1) })
  }
  const setWidth = (id: string, width: string) => {
    const others = Object.entries(own).filter(([one]) => one !== id)
    const mine = width === automatic ? [] : [[id, Number(width)] as const]
    onChange({ ...value, widths: Object.fromEntries([...others, ...mine]) })
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('ui.columns')}
      description={t('ui.columnsText')}
      actions={
        <>
          <Button
            look="quiet"
            onClick={() => {
              onChange({ sort: value.sort })
            }}
          >
            {t('ui.standard')}
          </Button>
          <Button onClick={onClose}>{t('ui.close')}</Button>
        </>
      }
    >
      <div ref={list}>
        {columns.map((column, index) => {
          const { id, header } = column
          const width = own[id]
          return (
            // The first column stays where it is, so it is nothing to take hold of.
            <div key={id} {...(index > 0 && { 'data-sort': id })} className={styles.column}>
              <Row
                title={header}
                end={
                  <>
                    <Select
                      hideLabel
                      label={t('ui.widthOf', { name: header })}
                      value={width === undefined ? automatic : String(width)}
                      onChange={(next) => {
                        setWidth(id, next)
                      }}
                      options={[
                        { value: automatic, label: t('ui.automatic') },
                        ...[...new Set([...widths, ...(width === undefined ? [] : [width])])]
                          .sort((one, other) => one - other)
                          .map((one) => ({ value: String(one), label: `${String(one)} px` })),
                      ]}
                    />
                    <IconButton
                      icon="arrow-up"
                      size="small"
                      label={t('ui.columnUp', { name: header })}
                      disabled={index < 2}
                      onClick={() => {
                        move(index, index - 1)
                      }}
                    />
                    <IconButton
                      icon="arrow-down"
                      size="small"
                      label={t('ui.columnDown', { name: header })}
                      disabled={index === 0 || index === columns.length - 1}
                      onClick={() => {
                        move(index, index + 1)
                      }}
                    />
                    <Switch
                      label={t('ui.showColumn', { name: header })}
                      checked={isShown(value, column, index)}
                      disabled={index === 0}
                      onChange={(on) => {
                        onChange(show(value, column, on))
                      }}
                    />
                  </>
                }
              />
            </div>
          )
        })}
        <Sorting
          list={list}
          ids={columns.slice(1).map(({ id }) => id)}
          onMove={(from, to) => {
            move(from + 1, to + 1)
          }}
        />
      </div>
    </Dialog>
  )
}
