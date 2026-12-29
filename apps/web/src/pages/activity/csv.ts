/**
 * A table as a file for Excel. Every field is quoted, so that a name with a comma stays one field.
 * What begins like a formula gets a quote before it: otherwise Excel would run what somebody else
 * has typed as a name.
 */
export const csvOf = (lines: readonly (readonly string[])[]): string =>
  lines
    .map((line) =>
      line
        .map((field) => (/^[=+\-@\t\r]/.test(field) ? `'${field}` : field))
        .map((field) => `"${field.replaceAll('"', '""')}"`)
        .join(','),
    )
    .join('\r\n')
