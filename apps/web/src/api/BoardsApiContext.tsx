import { createContext, useContext, type ReactNode } from 'react';
import { createHttpBoardsApi, type BoardsApi } from './boardsApi';

const defaultApi = createHttpBoardsApi();
const BoardsApiContext = createContext<BoardsApi>(defaultApi);

/** Lets tests (and later, offline or demo modes) swap the persistence implementation. */
export function BoardsApiProvider({ api, children }: { api: BoardsApi; children: ReactNode }) {
  return <BoardsApiContext.Provider value={api}>{children}</BoardsApiContext.Provider>;
}

export function useBoardsApi(): BoardsApi {
  return useContext(BoardsApiContext);
}
