import type { TaskLifecycleStatus } from './time.js';

export interface DependencyGraphTaskNode {
  id: string;
  title: string;
  status: TaskLifecycleStatus;
  deletedAt: Date | null;
  dependsOnTaskIds: readonly string[];
}

export interface DependencyNodeRef {
  id: string;
  title: string;
  status: TaskLifecycleStatus;
  isDeleted: boolean;
}

export interface TaskDependencyAnalysis {
  isBlocked: boolean;
  isActionable: boolean;
  blockingReasons: string[];
  directPrerequisites: DependencyNodeRef[];
  transitivePrerequisiteIds: string[];
  directDependents: DependencyNodeRef[];
  downstreamImpactIds: string[];
}

export interface DependencyValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates whether adding edge (taskId depends on prerequisiteId) preserves DAG acyclicity.
 */
export function validateAddPrerequisite(
  nodes: readonly DependencyGraphTaskNode[],
  taskId: string,
  prerequisiteId: string,
): DependencyValidationResult {
  if (taskId === prerequisiteId) {
    return { valid: false, reason: 'A task cannot depend on itself' };
  }

  const nodeMap = new Map<string, DependencyGraphTaskNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  const target = nodeMap.get(taskId);
  const prerequisite = nodeMap.get(prerequisiteId);
  if (!target || target.deletedAt !== null) {
    return { valid: false, reason: 'Target task not found' };
  }
  if (!prerequisite || prerequisite.deletedAt !== null) {
    return { valid: false, reason: 'Prerequisite task not found' };
  }
  if (target.dependsOnTaskIds.includes(prerequisiteId)) {
    return { valid: false, reason: 'Dependency already exists' };
  }

  // If prerequisiteId (transitively) depends on taskId, adding taskId -> prerequisiteId creates a cycle.
  const visited = new Set<string>();
  const stack = [prerequisiteId];
  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId || visited.has(currentId)) {
      continue;
    }
    if (currentId === taskId) {
      return { valid: false, reason: 'Adding this dependency would create a cycle' };
    }
    visited.add(currentId);
    const currentNode = nodeMap.get(currentId);
    if (currentNode) {
      for (const nextPrereqId of currentNode.dependsOnTaskIds) {
        if (!visited.has(nextPrereqId)) {
          stack.push(nextPrereqId);
        }
      }
    }
  }

  return { valid: true };
}

/**
 * Computes deterministic topological ordering (prerequisites before dependents) for active tasks.
 */
export function computeTopologicalOrder(
  nodes: readonly DependencyGraphTaskNode[],
): { orderedIds: string[]; hasCycle: boolean } {
  const activeNodes = nodes.filter((n) => n.deletedAt === null);
  const activeIds = new Set(activeNodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const node of activeNodes) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }

  for (const node of activeNodes) {
    let validPrereqs = 0;
    for (const prereqId of node.dependsOnTaskIds) {
      if (activeIds.has(prereqId)) {
        validPrereqs += 1;
        dependents.get(prereqId)?.push(node.id);
      }
    }
    inDegree.set(node.id, validPrereqs);
  }

  const queue = activeNodes
    .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
    .map((n) => n.id)
    .sort();

  const orderedIds: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    orderedIds.push(current);

    for (const depId of dependents.get(current) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 0) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        queue.push(depId);
        queue.sort();
      }
    }
  }

  return {
    orderedIds,
    hasCycle: orderedIds.length !== activeNodes.length,
  };
}

/**
 * Analyzes direct/transitive prerequisites, downstream dependents, and blocked status for a task.
 * Deleted prerequisites are explicitly flagged as blocking rather than silently treated as completed.
 */
export function analyzeTaskDependencies(
  nodes: readonly DependencyGraphTaskNode[],
  taskId: string,
): TaskDependencyAnalysis {
  const nodeMap = new Map<string, DependencyGraphTaskNode>();
  const reverseAdj = new Map<string, DependencyGraphTaskNode[]>();

  for (const node of nodes) {
    nodeMap.set(node.id, node);
    if (node.deletedAt === null) {
      for (const prereqId of node.dependsOnTaskIds) {
        const list = reverseAdj.get(prereqId) ?? [];
        list.push(node);
        reverseAdj.set(prereqId, list);
      }
    }
  }

  const target = nodeMap.get(taskId);
  if (!target) {
    return {
      isBlocked: false,
      isActionable: false,
      blockingReasons: [],
      directPrerequisites: [],
      transitivePrerequisiteIds: [],
      directDependents: [],
      downstreamImpactIds: [],
    };
  }

  const directPrerequisites: DependencyNodeRef[] = [];
  const blockingReasons: string[] = [];

  for (const prereqId of target.dependsOnTaskIds) {
    const prereq = nodeMap.get(prereqId);
    if (!prereq || prereq.deletedAt !== null) {
      const title = prereq?.title ?? 'Deleted task';
      directPrerequisites.push({
        id: prereqId,
        title,
        status: prereq?.status ?? 'pending',
        isDeleted: true,
      });
      blockingReasons.push(`Prerequisite "${title}" was deleted; remove dependency to unblock`);
      continue;
    }

    directPrerequisites.push({
      id: prereq.id,
      title: prereq.title,
      status: prereq.status,
      isDeleted: false,
    });

    if (prereq.status !== 'completed') {
      blockingReasons.push(`Waiting on "${prereq.title}"`);
    }
  }

  // Transitive prerequisites (BFS over dependsOnTaskIds)
  const transitivePrerequisiteIds: string[] = [];
  const visitedPrereqs = new Set<string>([taskId]);
  const prereqQueue = [...target.dependsOnTaskIds];
  while (prereqQueue.length > 0) {
    const pid = prereqQueue.shift()!;
    if (visitedPrereqs.has(pid)) continue;
    visitedPrereqs.add(pid);
    transitivePrerequisiteIds.push(pid);
    const pnode = nodeMap.get(pid);
    if (pnode) {
      for (const nextPid of pnode.dependsOnTaskIds) {
        if (!visitedPrereqs.has(nextPid)) {
          prereqQueue.push(nextPid);
        }
      }
    }
  }

  // Direct and transitive downstream dependents
  const directDependents: DependencyNodeRef[] = (reverseAdj.get(taskId) ?? []).map((dep) => ({
    id: dep.id,
    title: dep.title,
    status: dep.status,
    isDeleted: false,
  }));

  const downstreamImpactIds: string[] = [];
  const visitedDownstream = new Set<string>([taskId]);
  const downQueue = directDependents.map((d) => d.id);
  while (downQueue.length > 0) {
    const did = downQueue.shift()!;
    if (visitedDownstream.has(did)) continue;
    visitedDownstream.add(did);
    downstreamImpactIds.push(did);
    for (const nextDep of reverseAdj.get(did) ?? []) {
      if (!visitedDownstream.has(nextDep.id)) {
        downQueue.push(nextDep.id);
      }
    }
  }

  const isBlocked = target.status === 'pending' && blockingReasons.length > 0;
  const isActionable = target.status === 'pending' && !isBlocked;

  return {
    isBlocked,
    isActionable,
    blockingReasons,
    directPrerequisites,
    transitivePrerequisiteIds,
    directDependents,
    downstreamImpactIds,
  };
}
