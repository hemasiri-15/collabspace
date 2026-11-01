import { createContext, useContext, type ReactNode } from 'react';
import { createHttpTemplatesApi, type TemplatesApi } from './templatesApi';

const TemplatesApiContext = createContext<TemplatesApi>(createHttpTemplatesApi());

export function TemplatesApiProvider({
  api,
  children,
}: {
  api: TemplatesApi;
  children: ReactNode;
}) {
  return <TemplatesApiContext.Provider value={api}>{children}</TemplatesApiContext.Provider>;
}
export function useTemplatesApi(): TemplatesApi {
  return useContext(TemplatesApiContext);
}
