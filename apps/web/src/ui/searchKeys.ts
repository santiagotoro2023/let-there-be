import { createContext, use } from 'react'

/** The keys that lead to the search of a page. People can change them. */
export const SearchKeysContext = createContext<readonly string[]>(['/'])
export const useSearchKeys = () => use(SearchKeysContext)
