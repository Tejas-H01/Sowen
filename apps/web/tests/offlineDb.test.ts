import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  clearOfflineDbForUser,
  enqueueOfflineCreateTask,
  enqueueOfflineDeleteTask,
  enqueueOfflineTaskStatusTransition,
  enqueueOfflineUpdateTask,
  getOfflineDbForUser,
  getOfflinePendingCounts,
  queryOfflineDashboard,
  queryOfflineTasks,
} from '../src/lib/offlineDb';

describe('Offline Dexie IndexedDB store & outbox isolation', () => {
  it('supports offline CRUD, filtering, per-user DB isolation, and logout wipe', async () => {
    const user1 = 'user-alpha-1';
    const user2 = 'user-beta-2';
    const timeZone = 'UTC';

    await clearOfflineDbForUser(user1);
    await clearOfflineDbForUser(user2);

    const created = await enqueueOfflineCreateTask(user1, timeZone, {
      title: 'Offline study block',
      description: 'Read distributed systems chapter',
      priority: 'high',
      category: 'Study',
      originalEstimateMinutes: 40,
    });

    await enqueueOfflineCreateTask(user2, timeZone, {
      title: 'Private user 2 task',
      priority: 'low',
      category: 'Personal',
    });

    // User 1 sees only User 1's tasks
    const user1List = await queryOfflineTasks(user1, timeZone, { search: 'Offline' });
    expect(user1List.items).toHaveLength(1);
    expect(user1List.items[0]?.title).toBe('Offline study block');

    const user2List = await queryOfflineTasks(user2, timeZone, {});
    expect(user2List.items).toHaveLength(1);
    expect(user2List.items[0]?.title).toBe('Private user 2 task');

    // Update, complete, reopen offline and inspect outbox + dashboard
    await enqueueOfflineUpdateTask(user1, timeZone, created.clientUuid, {
      title: 'Offline study block updated',
    });
    const completed = await enqueueOfflineTaskStatusTransition(
      user1,
      timeZone,
      created.clientUuid,
      'complete',
      2,
    );
    expect(completed.status).toBe('completed');
    expect(completed.version).toBe(3);

    const dashCompleted = await queryOfflineDashboard(user1, timeZone);
    expect(dashCompleted.counts.completed).toBe(1);
    expect(dashCompleted.counts.pending).toBe(0);

    await enqueueOfflineTaskStatusTransition(
      user1,
      timeZone,
      created.clientUuid,
      'reopen',
      3,
    );
    const dashReopened = await queryOfflineDashboard(user1, timeZone);
    expect(dashReopened.counts.pending).toBe(1);

    const countsBeforeDelete = await getOfflinePendingCounts(user1);
    expect(countsBeforeDelete.outboxCount).toBe(4);

    // Soft-delete removes from local task query and queues tombstone op
    await enqueueOfflineDeleteTask(user1, created.clientUuid, 4);
    const afterDelete = await queryOfflineTasks(user1, timeZone, {});
    expect(afterDelete.items).toHaveLength(0);

    const outboxAfterDelete = await getOfflineDbForUser(user1).outbox.orderBy('seq').toArray();
    expect(outboxAfterDelete).toHaveLength(5);
    expect(outboxAfterDelete[4]?.type).toBe('delete');

    // Clearing user1 DB wipes user1 data without touching user2
    await clearOfflineDbForUser(user1);
    const countsAfterWipe = await getOfflinePendingCounts(user1);
    expect(countsAfterWipe.outboxCount).toBe(0);

    const user2Intact = await queryOfflineTasks(user2, timeZone, {});
    expect(user2Intact.items).toHaveLength(1);

    await clearOfflineDbForUser(user1);
    await clearOfflineDbForUser(user2);
  });
});
