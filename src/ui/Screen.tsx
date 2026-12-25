import type { ReactNode } from 'react';

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return <main className="page"><h1>{title}</h1>{children}</main>;
}
