import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ToolId =
  'hand' | 'select' | 'rectangle' | 'ellipse' | 'line' | 'arrow' | 'pen' | 'text' | 'sticky';

export interface UiState {
  tool: ToolId;
  shortcutsOpen: boolean;
}

const initialState: UiState = { tool: 'select', shortcutsOpen: false };

/** Editor UI configuration. Board content lives in the Yjs document, never here. */
const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toolSelected(state, action: PayloadAction<ToolId>) {
      state.tool = action.payload;
    },
    shortcutsToggled(state, action: PayloadAction<boolean | undefined>) {
      state.shortcutsOpen = action.payload ?? !state.shortcutsOpen;
    },
  },
});

export const { toolSelected, shortcutsToggled } = uiSlice.actions;
export default uiSlice.reducer;
