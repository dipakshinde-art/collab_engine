/**
 * Operation type definitions for the OT engine.
 *
 * An Insert operation:
 *   { type: 'insert', position: Number, content: String, revision: Number, userId: String }
 *
 * A Delete operation:
 *   { type: 'delete', position: Number, length: Number, revision: Number, userId: String }
 */

const createInsert = (position, content, revision, userId) => ({
  type: 'insert',
  position,
  content,
  revision,
  userId,
});

const createDelete = (position, length, revision, userId) => ({
  type: 'delete',
  position,
  length,
  revision,
  userId,
});

const isInsert = (op) => op.type === 'insert';
const isDelete = (op) => op.type === 'delete';

module.exports = { createInsert, createDelete, isInsert, isDelete };
