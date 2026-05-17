import { Folder, Search, Server, Settings } from 'lucide-react';
import { useLayoutStore } from '@/stores/layout-store';
import { cn } from '@/lib/utils';

const panels = [
  { id: 0, icon: Folder, label: 'Explorer' },
  { id: 1, icon: Search, label: 'Search' },
  { id: 2, icon: Server, label: 'Connections' },
];

export function ActivityBar() {
  const { activePanel, sidebarVisible, togglePanel } = useLayoutStore();
  const settingsOpen = useLayoutStore((s) => s._settingsOpen);

  return (
    <div className="flex flex-col items-center w-12 bg-zinc-950 border-r border-border py-1">
      {panels.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          onClick={() => togglePanel(id)}
          className={cn(
            'relative w-12 h-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors',
            activePanel === id && sidebarVisible && 'text-foreground'
          )}
          title={label}
        >
          {activePanel === id && sidebarVisible && (
            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 bg-blue-500 rounded-r" />
          )}
          <Icon className="w-5 h-5" />
        </button>
      ))}

      <div className="flex-1" />

      <button
        onClick={() => {
          // Open settings dialog - handled by parent
          window.dispatchEvent(new CustomEvent('open-settings'));
        }}
        className="w-12 h-12 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
        title="Settings"
      >
        <Settings className="w-5 h-5" />
      </button>
    </div>
  );
}
