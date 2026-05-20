import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

export function SearchPanel() {
  return (
    <div className="flex flex-col h-full select-none">
      <div className="px-4 py-2 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Search
        </span>
      </div>
      <div className="px-3 pb-2">
        <Input
          placeholder="Search files..."
          className="h-7 text-xs bg-background border-border"
        />
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
        <Search className="w-8 h-8" />
        <p className="text-xs">Enter keywords to search files</p>
      </div>
    </div>
  );
}
