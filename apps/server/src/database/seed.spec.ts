import fs from 'fs';
import os from 'os';
import path from 'path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { RESUME_PROFILE } from './resume-data';
import { PROFILE_ID, seedDatabase } from './seed';

import type { ResumeProfile } from '@personal-profile/shared';

const tempDirs: string[] = [];

function createDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-seed-'));
  tempDirs.push(dir);
  return path.join(dir, 'profile.db');
}

function readRows(dbPath: string): { id: string; payload: string; updated_at: string }[] {
  const db = new Database(dbPath);
  const rows = db.prepare('SELECT id, payload, updated_at FROM profile ORDER BY id').all() as {
    id: string;
    payload: string;
    updated_at: string;
  }[];
  db.close();
  return rows;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('seedDatabase', () => {
  it('空库时建表并写入默认简历种子记录', () => {
    const dbPath = createDbPath();
    seedDatabase(dbPath);

    const rows = readRows(dbPath);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(PROFILE_ID);
    expect(JSON.parse(rows[0]!.payload)).toEqual(RESUME_PROFILE);
  });

  it('默认记录与代码种子一致时跳过写入，updated_at 保持不变', () => {
    const dbPath = createDbPath();
    seedDatabase(dbPath);

    const db = new Database(dbPath);
    db.prepare('UPDATE profile SET updated_at = ? WHERE id = ?').run(
      '2000-01-01 00:00:00',
      PROFILE_ID
    );
    db.close();

    seedDatabase(dbPath);

    const rows = readRows(dbPath);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.updated_at).toBe('2000-01-01 00:00:00');
    expect(JSON.parse(rows[0]!.payload)).toEqual(RESUME_PROFILE);
  });

  it('种子变更时覆盖默认记录并保留其他记录', () => {
    const dbPath = createDbPath();
    seedDatabase(dbPath);

    const db = new Database(dbPath);
    db.prepare('UPDATE profile SET updated_at = ? WHERE id = ?').run(
      '2000-01-01 00:00:00',
      PROFILE_ID
    );
    db.prepare('INSERT INTO profile (id, payload) VALUES (?, ?)').run(
      'custom',
      JSON.stringify({ note: 'keep me' })
    );
    db.close();

    const updatedProfile: ResumeProfile = {
      ...RESUME_PROFILE,
      basicInfo: { ...RESUME_PROFILE.basicInfo, age: 30 },
    };
    seedDatabase(dbPath, updatedProfile);

    const rows = readRows(dbPath);
    expect(rows.map((row) => row.id)).toEqual(['custom', PROFILE_ID]);

    const defaultRow = rows.find((row) => row.id === PROFILE_ID)!;
    expect(JSON.parse(defaultRow.payload)).toEqual(updatedProfile);
    expect(defaultRow.updated_at).not.toBe('2000-01-01 00:00:00');

    const customRow = rows.find((row) => row.id === 'custom')!;
    expect(JSON.parse(customRow.payload)).toEqual({ note: 'keep me' });
  });
});
