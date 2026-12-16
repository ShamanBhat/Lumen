import { CalendarDays, Columns3, MessagesSquare, Rows3, Target, type LucideIcon } from 'lucide-react';
import type { Layout } from '@/store/ui';

export const LAYOUTS: { id: Layout; name: string; blurb: string; icon: LucideIcon }[] = [
  { id: 'board', name: 'Board', blurb: 'Kanban lanes for triage', icon: Columns3 },
  { id: 'classic', name: 'Classic', blurb: 'Sidebar, list and reader', icon: Rows3 },
  { id: 'focus', name: 'Focus', blurb: 'One conversation at a time', icon: Target },
  { id: 'chat', name: 'Chat', blurb: 'People-first, like a messenger', icon: MessagesSquare },
  { id: 'brief', name: 'Daily brief', blurb: 'A digest of your day', icon: CalendarDays },
];

export const layoutInfo = (id: Layout) => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
