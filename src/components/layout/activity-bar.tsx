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

  return (
    <div className="flex flex-col items-center w-12 bg-sidebar/80 border-r border-border py-1.5 shrink-0">
      {/* Brand accent */}
      <div className="h-6 flex items-center justify-center">
        <div className="h-1 w-1 rounded-full bg-primary/70 shadow-[0_0_8px_var(--glow)]" />
      </div>

      <div className="flex flex-col items-center gap-1 mt-1">
        {panels.map(({ id, icon: Icon, label }) => {
          const isActive = activePanel === id && sidebarVisible;
          return (
            <button
              key={id}
              onClick={() => togglePanel(id)}
              className={cn(
                'group relative w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer',
                isActive
                  ? 'text-foreground bg-accent/60'
                  : 'text-muted-foreground/70 hover:text-foreground hover:bg-accent/30'
              )}
              title={label}
            >
              {isActive && (
                <span className="absolute -left-1 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-primary shadow-[0_0_10px_var(--glow)]" />
              )}
              <Icon
                className={cn(
                  'w-[19px] h-[19px] transition-transform duration-200',
                  isActive ? 'scale-105' : 'group-hover:scale-110'
                )}
                strokeWidth={isActive ? 2 : 1.75}
              />
            </button>
          );
        })}
      </div>

      <div className="flex-1" />

      <div className="w-6 h-px bg-border/70 mb-1.5" />

      <button
        onClick={() => window.dispatchEvent(new CustomEvent('open-settings'))}
        className="group w-10 h-10 flex items-center justify-center rounded-lg text-muted-foreground/70 hover:text-foreground hover:bg-accent/30 transition-colors cursor-pointer"
        title="Settings"
      >
        <Settings className="w-[19px] h-[19px] transition-transform duration-200 group-hover:rotate-45" strokeWidth={1.75} />
      </button>
    </div>
  );
}
