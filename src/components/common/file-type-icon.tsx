import {
  Braces,
  Container,
  FileCode,
  FileCode2,
  FileCog,
  FileText,
  Hash,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { detectLanguage } from '@/lib/languages';
import { cn } from '@/lib/utils';

interface FileTypeIconProps {
  fileName: string;
  size?: number;
  className?: string;
}

interface IconSpec {
  icon: LucideIcon;
  className: string;
}

const DEFAULT_ICON: IconSpec = { icon: FileText, className: 'text-muted-foreground/75' };

/** Language-aware file icon with restrained accent colours for light/dark UI. */
function resolveIcon(language: string): IconSpec {
  switch (language) {
    case 'javascript':
      return { icon: FileCode2, className: 'text-amber-600 dark:text-amber-400' };
    case 'typescript':
      return { icon: FileCode2, className: 'text-sky-600 dark:text-sky-400' };
    case 'json':
      return { icon: Braces, className: 'text-yellow-600 dark:text-yellow-300' };
    case 'c':
    case 'cpp':
      return { icon: FileCode2, className: 'text-blue-600 dark:text-blue-400' };
    case 'csharp':
      return { icon: FileCode2, className: 'text-violet-600 dark:text-violet-400' };
    case 'python':
      return { icon: FileCode2, className: 'text-emerald-600 dark:text-emerald-400' };
    case 'rust':
      return { icon: FileCode2, className: 'text-orange-600 dark:text-orange-400' };
    case 'go':
      return { icon: FileCode2, className: 'text-cyan-600 dark:text-cyan-400' };
    case 'java':
    case 'kotlin':
    case 'scala':
      return { icon: FileCode2, className: 'text-red-600 dark:text-red-400' };
    case 'ruby':
      return { icon: FileCode2, className: 'text-rose-600 dark:text-rose-400' };
    case 'php':
      return { icon: FileCode2, className: 'text-indigo-600 dark:text-indigo-400' };
    case 'swift':
      return { icon: FileCode2, className: 'text-orange-600 dark:text-orange-300' };
    case 'objective-c':
    case 'lua':
    case 'r':
    case 'dart':
      return { icon: FileCode2, className: 'text-violet-600 dark:text-violet-400' };
    case 'html':
    case 'xml':
      return { icon: FileCode, className: 'text-orange-600 dark:text-orange-400' };
    case 'css':
    case 'scss':
    case 'less':
      return { icon: Hash, className: 'text-pink-600 dark:text-pink-400' };
    case 'markdown':
    case 'mdx':
      return { icon: FileText, className: 'text-sky-600 dark:text-sky-300' };
    case 'shell':
      return { icon: SquareTerminal, className: 'text-emerald-600 dark:text-emerald-400' };
    case 'dockerfile':
      return { icon: Container, className: 'text-sky-600 dark:text-sky-400' };
    case 'cmake':
    case 'makefile':
      return { icon: FileCog, className: 'text-amber-600 dark:text-amber-300/90' };
    case 'ini':
    case 'yaml':
      return { icon: FileCog, className: 'text-muted-foreground/80' };
    case 'sql':
    case 'graphql':
    case 'protobuf':
      return { icon: FileCode, className: 'text-fuchsia-600 dark:text-fuchsia-400/90' };
    default:
      return DEFAULT_ICON;
  }
}

export function FileTypeIcon({ fileName, size = 14, className }: FileTypeIconProps) {
  const { icon: Icon, className: tone } = resolveIcon(detectLanguage(fileName));
  return (
    <Icon
      aria-hidden="true"
      strokeWidth={1.8}
      className={cn('shrink-0', tone, className)}
      style={{ width: size, height: size }}
    />
  );
}
