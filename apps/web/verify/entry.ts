// Bundled for the browser by browserRender.mjs. Not part of the app build.
import { exportBoardSvg } from '../src/board/exporters';
import { renderScene } from '../src/canvas/renderer';
import { setLayerFactoryForTests } from '../src/canvas/opacityLayer';
(window as unknown as { P: unknown }).P = { renderScene, exportBoardSvg, setLayerFactoryForTests };
