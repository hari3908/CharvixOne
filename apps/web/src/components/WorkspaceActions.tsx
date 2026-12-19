import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const WorkspaceActionsContext = createContext<HTMLElement | null>(null);

export function WorkspaceActions({ children }: { children: ReactNode }) {
  const target = useContext(WorkspaceActionsContext);
  return target ? createPortal(children, target) : null;
}
