// Route mẫu CRUD. File routes/<name>.ts tự được mount tại /api/<name>. Copy file này khi cần resource mới.
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { HttpError } from '../lib/http.js';

export const router = Router();

const ItemInput = z.object({
  title: z.string().trim().min(1).max(200),
  done: z.boolean().optional(),
});

const toItem = (row: any) => row && { ...row, done: Boolean(row.done) };

router.get('/', (_req, res) => {
  res.json(db.prepare('SELECT * FROM items ORDER BY id DESC').all().map(toItem));
});

router.post('/', (req, res) => {
  const { title, done = false } = ItemInput.parse(req.body);
  const { lastInsertRowid } = db.prepare('INSERT INTO items (title, done) VALUES (?, ?)').run(title, done ? 1 : 0);
  res.status(201).json(toItem(db.prepare('SELECT * FROM items WHERE id = ?').get(lastInsertRowid)));
});

router.patch('/:id', (req, res) => {
  const patch = ItemInput.partial().parse(req.body);
  const current = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!current) throw new HttpError(404, 'Item not found');
  const next = { ...toItem(current), ...patch };
  db.prepare('UPDATE items SET title = ?, done = ? WHERE id = ?').run(next.title, next.done ? 1 : 0, req.params.id);
  res.json(next);
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM items WHERE id = ?').run(req.params.id);
  res.status(204).end();
});
