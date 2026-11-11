const key = (boardId: string) => `collabspace:board:${boardId}:editorToken`;

export function saveEditorToken(boardId: string, token: string): void {
  localStorage.setItem(key(boardId), token);
}

export function getBoardAccessToken(boardId: string): string | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const sharedToken = params.get('access');

  if (sharedToken) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
    return sharedToken;
  }

  return localStorage.getItem(key(boardId));
}

export function getSavedEditorToken(boardId: string): string | null {
  return localStorage.getItem(key(boardId));
}
