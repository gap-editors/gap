import * as React from 'react'
import { useMachine, normalizeProps } from '@destyler/react'
import * as tree from '@destyler/tree'
import { ChevronRight, File, Folder, FolderOpen } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FileNode } from '@/types/file'

// ============================================================================
// 类型定义
// ============================================================================

export interface FileTreeProps {
  /** 树的根节点列表 */
  nodes: FileNode[]
  /** 子节点映射 (path -> children) */
  childrenMap: Record<string, FileNode[]>
  /** 已展开的路径集合 */
  expandedPaths: Set<string>
  /** 已选中的路径 */
  selectedPath: string | null
  /** 点击文件夹时触发 */
  onToggleExpand: (path: string) => void
  /** 点击文件时触发 */
  onFileClick: (node: FileNode) => void
  /** 选中路径变化 */
  onSelectPath: (path: string | null) => void
  /** 自定义 className */
  className?: string
  /** 渲染额外的行内容（如内联创建输入框） */
  extraRows?: React.ReactNode
}

// ============================================================================
// 将 FileNode 转换为 Destyler Tree 的 collection 格式
// ============================================================================

interface TreeNodeData {
  id: string
  name: string
  isDir: boolean
  path: string
  children?: TreeNodeData[]
}

function fileNodeToTreeNode(node: FileNode, childrenMap: Record<string, FileNode[]>): TreeNodeData {
  const result: TreeNodeData = {
    id: node.path,
    name: node.name,
    isDir: node.isDir,
    path: node.path,
  }

  if (node.isDir) {
    const childNodes = childrenMap[node.path] ?? []
    result.children = childNodes.map(child => fileNodeToTreeNode(child, childrenMap))
  }

  return result
}

function buildCollection(
  rootNodes: FileNode[],
  childrenMap: Record<string, FileNode[]>
) {
  const treeNodes = rootNodes.map(node => fileNodeToTreeNode(node, childrenMap))

  return tree.collection<TreeNodeData>({
    nodeToValue: (node) => node.id,
    nodeToString: (node) => node.name,
    rootNode: {
      id: 'ROOT',
      name: '',
      isDir: true,
      path: '',
      children: treeNodes,
    },
  })
}

// ============================================================================
// 递归渲染节点
// ============================================================================

function TreeNodeRenderer({
  node,
  indexPath,
  api,
  onFileClick,
}: {
  node: TreeNodeData
  indexPath: number[]
  api: ReturnType<typeof tree.connect>
  onFileClick: (node: FileNode) => void
}) {
  const nodeProps = { indexPath, node }
  const nodeState = api.getNodeState(nodeProps)

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    if (node.isDir) {
      // 文件夹展开/折叠由 destyler 状态机处理
    } else {
      onFileClick({ name: node.name, path: node.path, isDir: false, isFile: true, isSymlink: false, type: 'file', size: 0 })
    }
  }

  if (nodeState.isBranch) {
    return (
      <div {...api.getBranchProps(nodeProps)}>
        <div
          {...api.getBranchControlProps(nodeProps)}
          className={cn(
            'flex items-center gap-1 py-0.5 pr-2 cursor-pointer hover:bg-accent/50 text-sm select-none',
            nodeState.selected && 'bg-accent text-accent-foreground',
          )}
          onClick={handleClick}
        >
          <span {...api.getBranchIndicatorProps(nodeProps)} className="flex items-center justify-center w-3.5 shrink-0">
            <ChevronRight
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-transform text-muted-foreground',
                nodeState.expanded && 'rotate-90'
              )}
            />
          </span>
          {nodeState.expanded ? (
            <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-blue-400 shrink-0" />
          )}
          <span {...api.getBranchTextProps(nodeProps)} className="truncate ml-0.5">
            {node.name}
          </span>
        </div>
        <div {...api.getBranchContentProps(nodeProps)}>
          {node.children?.map((child, idx) => (
            <TreeNodeRenderer
              key={child.id}
              node={child}
              indexPath={[...indexPath, idx]}
              api={api}
              onFileClick={onFileClick}
            />
          ))}
        </div>
      </div>
    )
  }

  // 叶子节点（文件）
  return (
    <div
      {...api.getItemProps(nodeProps)}
      className={cn(
        'flex items-center gap-1 py-0.5 pr-2 cursor-pointer hover:bg-accent/50 text-sm select-none',
        nodeState.selected && 'bg-accent text-accent-foreground',
      )}
      onClick={handleClick}
    >
      <span className="w-3.5 shrink-0" />
      <File className="w-4 h-4 text-muted-foreground shrink-0" />
      <span {...api.getItemTextProps(nodeProps)} className="truncate ml-0.5">
        {node.name}
      </span>
    </div>
  )
}

// ============================================================================
// 主组件
// ============================================================================

export function DestylerFileTree({
  nodes,
  childrenMap,
  expandedPaths,
  selectedPath,
  onToggleExpand,
  onFileClick,
  onSelectPath,
  className,
  extraRows,
}: FileTreeProps) {
  const id = React.useId()

  // 构建 collection（仅在数据变化时重建）
  const collection = React.useMemo(
    () => buildCollection(nodes, childrenMap),
    [nodes, childrenMap]
  )

  // 展开的路径转为数组
  const expandedValue = React.useMemo(() => Array.from(expandedPaths), [expandedPaths])
  const selectedValue = React.useMemo(
    () => selectedPath ? [selectedPath] : [],
    [selectedPath]
  )

  const [state, send] = useMachine(
    tree.machine({
      id,
      collection,
      expandedValue,
      selectedValue,
      expandOnClick: true,
      selectionMode: 'single',
      onExpandedChange: (details) => {
        // 找出新增的展开路径，触发 onToggleExpand 加载子目录
        const newExpanded = new Set(details.expandedValue)
        for (const path of newExpanded) {
          if (!expandedPaths.has(path) && path !== 'ROOT') {
            onToggleExpand(path)
          }
        }
        // 找出被关闭的路径
        for (const path of expandedPaths) {
          if (!newExpanded.has(path)) {
            onToggleExpand(path)
          }
        }
      },
      onSelectionChange: (details) => {
        const selected = details.selectedValue[0] ?? null
        onSelectPath(selected)
      },
    })
  )

  const api = tree.connect(state, send, normalizeProps)

  // 当外部 expandedPaths 变化时，同步到状态机
  React.useEffect(() => {
    const currentExpanded = api.expandedValue
    const desiredExpanded = Array.from(expandedPaths)
    // 简单比较，如果不同则同步
    if (JSON.stringify(currentExpanded.sort()) !== JSON.stringify(desiredExpanded.sort())) {
      api.setExpandedValue(desiredExpanded)
    }
  }, [expandedPaths, api])

  // 当外部 selectedPath 变化时，同步到状态机
  React.useEffect(() => {
    const currentSelected = api.selectedValue
    const desiredSelected = selectedPath ? [selectedPath] : []
    if (JSON.stringify(currentSelected) !== JSON.stringify(desiredSelected)) {
      api.setSelectedValue(desiredSelected)
    }
  }, [selectedPath, api])

  // 当 collection 变化时，需要更新
  React.useEffect(() => {
    // collection 变化后需要重新初始化
    // Destyler 的 useMachine 在 collection 变化时会自动处理
  }, [collection])

  return (
    <div {...api.getRootProps()} className={cn('min-h-full', className)}>
      <div {...api.getTreeProps()} className="py-0.5">
        {api.collection.rootNode.children?.map((node: TreeNodeData, index: number) => (
          <TreeNodeRenderer
            key={node.id}
            node={node}
            indexPath={[index]}
            api={api}
            onFileClick={onFileClick}
          />
        ))}
      </div>
      {extraRows}
    </div>
  )
}
