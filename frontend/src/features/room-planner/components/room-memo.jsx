import React from 'react';
import { MAX_ROOM_MEMO_LENGTH } from '../utils/room-state';
import './room-memo.css';

export function RoomMemo({ memo, setMemo, collaboration, editable, textareaRef = null }) {
  const { status, error, pending } = collaboration;
  const message = error
    || (status === 'connected'
      ? pending ? 'メモを同期しています…' : '共同編集者に共有されています。'
      : status === 'local'
        ? 'このブラウザに保存されます。共有中は参加者にも同期されます。'
        : '共有部屋へ接続後に編集できます。');

  return <section className="room-memo" aria-label="部屋のメモ">
    <div className="room-memo-heading">
      <h2>部屋のメモ</h2>
    </div>
    <span className="room-memo-status" role="status">{message}</span>
    <textarea ref={textareaRef} aria-label="部屋のメモ" value={memo} maxLength={MAX_ROOM_MEMO_LENGTH}
      placeholder="部屋についてのメモを入力" disabled={!editable}
      onChange={event => setMemo(event.target.value)} />
    <div className="room-memo-footer">{memo.length}/{MAX_ROOM_MEMO_LENGTH}文字</div>
  </section>;
}
