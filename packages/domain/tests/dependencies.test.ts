import { describe, expect, it } from 'vitest';
import {
  analyzeTaskDependencies,
  computeTopologicalOrder,
  validateAddPrerequisite,
  type DependencyGraphTaskNode,
} from '../src/index.js';

describe('@sowen/domain task dependency DAG', () => {
  const baseNodes: DependencyGraphTaskNode[] = [
    { id: 'A', title: 'Schema', status: 'completed', deletedAt: null, dependsOnTaskIds: [] },
    { id: 'B', title: 'API', status: 'pending', deletedAt: null, dependsOnTaskIds: ['A'] },
    { id: 'C', title: 'Frontend', status: 'pending', deletedAt: null, dependsOnTaskIds: ['B'] },
    { id: 'D', title: 'Tests', status: 'pending', deletedAt: null, dependsOnTaskIds: ['C'] },
  ];

  it('rejects self, duplicate, and transitive cycle edges', () => {
    expect(validateAddPrerequisite(baseNodes, 'B', 'B')).toEqual({
      valid: false,
      reason: 'A task cannot depend on itself',
    });

    expect(validateAddPrerequisite(baseNodes, 'B', 'A')).toEqual({
      valid: false,
      reason: 'Dependency already exists',
    });

    // A -> D would form A <- B <- C <- D <- A cycle
    expect(validateAddPrerequisite(baseNodes, 'A', 'D')).toEqual({
      valid: false,
      reason: 'Adding this dependency would create a cycle',
    });

    expect(validateAddPrerequisite(baseNodes, 'D', 'A')).toEqual({ valid: true });
  });

  it('computes topological order and transitive downstream impact', () => {
    const topo = computeTopologicalOrder(baseNodes);
    expect(topo.hasCycle).toBe(false);
    expect(topo.orderedIds).toEqual(['A', 'B', 'C', 'D']);

    const bAnalysis = analyzeTaskDependencies(baseNodes, 'B');
    expect(bAnalysis.isBlocked).toBe(false); // A is completed
    expect(bAnalysis.isActionable).toBe(true);
    expect(bAnalysis.downstreamImpactIds).toEqual(['C', 'D']);

    const cAnalysis = analyzeTaskDependencies(baseNodes, 'C');
    expect(cAnalysis.isBlocked).toBe(true); // B is pending
    expect(cAnalysis.isActionable).toBe(false);
    expect(cAnalysis.blockingReasons).toEqual(['Waiting on "API"']);
    expect(cAnalysis.transitivePrerequisiteIds).toEqual(['B', 'A']);
  });

  it('does not silently treat a deleted prerequisite as completed', () => {
    const withDeletedPrereq: DependencyGraphTaskNode[] = [
      {
        id: 'A',
        title: 'Deleted Prereq',
        status: 'pending',
        deletedAt: new Date('2026-12-18T10:00:00.000Z'),
        dependsOnTaskIds: [],
      },
      {
        id: 'B',
        title: 'Dependent',
        status: 'pending',
        deletedAt: null,
        dependsOnTaskIds: ['A'],
      },
    ];

    const analysis = analyzeTaskDependencies(withDeletedPrereq, 'B');
    expect(analysis.isBlocked).toBe(true);
    expect(analysis.blockingReasons[0]).toMatch(/was deleted/);
    expect(analysis.directPrerequisites[0]?.isDeleted).toBe(true);
  });
});
