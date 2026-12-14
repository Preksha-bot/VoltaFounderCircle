'use client';

/**
 * One part of a preview card, edited in place (spec 02 A6.3, A6.5; ASSUMPTIONS B3).
 *
 * It reads as text until the founder taps it: there is no input box before the tap, and nothing
 * has to be edited. A tap opens the box with the same text in it and "Done" under it.
 *
 * What is typed is put on the card when the box loses focus, not only at "Done". A founder who
 * edits the wording and goes straight to "Only Volta" or "Submit" has left the box, so the card
 * already holds the edit: what is posted is what is on the card (spec 02 A6.10). The box stays
 * open until "Done", so nothing moves under the button being pressed.
 *
 * The text lives in the open page only (privacy rule 5). The box carries no `name`, so it is
 * never part of the form's own data.
 */

import { useState, type ReactElement } from 'react';

import { Button, Stack, TextArea, TextInput, VisuallyHidden } from '@/ui';

import { cardExtraCopy } from '../copy';

import styles from './EditableText.module.css';

/** The rows of the wording's box: enough for a short paragraph without scrolling. */
const WORDING_BOX_ROWS = 5;

/** Props of `EditableText`. */
export interface EditableTextProps {
  /** Names the part for the box's label: "Description", "Would help". */
  readonly label: string;
  /** The text on the card now. */
  readonly value: string;
  /** The longest text the part can hold (B8). */
  readonly maxLength: number;
  /** How the text is drawn while it is not being edited. */
  readonly look: 'wording' | 'line';
  /** True for the description: a box of several lines. */
  readonly isMultiline?: boolean;
  /**
   * True for a part that cannot be empty (the description): a blank edit puts the
   * card's text back in the box. False for the optional line, where blank takes it off the card.
   */
  readonly isRequired?: boolean;
  /** Words shown before the text that are not part of it: "Would help:". */
  readonly prefix?: string;
  /** True while a save is running: the part cannot be opened or changed. */
  readonly isDisabled?: boolean;
  /** Called with the text as typed when the box loses focus or "Done" is pressed. */
  readonly onCommit: (text: string) => void;
}

/** Renders one editable part of a card: text, or after a tap the box to change it. */
export function EditableText({
  label,
  value,
  maxLength,
  look,
  isMultiline = false,
  isRequired = false,
  prefix,
  isDisabled = false,
  onCommit,
}: EditableTextProps): ReactElement {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [shownValue, setShownValue] = useState(value);
  // The card's text changed from outside the box ("Use my own words", or the edit just put on
  // the card, trimmed): the box follows the card.
  if (shownValue !== value) {
    setShownValue(value);
    setDraft(value);
  }

  function commit(): void {
    if (isRequired && draft.trim() === '') {
      setDraft(value);
      return;
    }
    onCommit(draft);
  }

  if (!isEditing) {
    return (
      <button
        type="button"
        className={`${styles.text} ${styles[look]}`}
        disabled={isDisabled}
        onClick={() => setIsEditing(true)}
      >
        {prefix !== undefined && <span className={styles.prefix}>{prefix} </span>}
        {value}
        <VisuallyHidden> {cardExtraCopy.editPart(label)}</VisuallyHidden>
      </button>
    );
  }

  const done = (
    <div>
      <Button
        size="sm"
        disabled={isDisabled}
        onClick={() => {
          commit();
          setIsEditing(false);
        }}
      >
        {cardExtraCopy.doneEditing}
      </Button>
    </div>
  );
  if (isMultiline) {
    return (
      <Stack gap="2">
        <TextArea
          label={label}
          rows={WORDING_BOX_ROWS}
          maxLength={maxLength}
          value={draft}
          disabled={isDisabled}
          autoFocus
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
        />
        {done}
      </Stack>
    );
  }
  return (
    <Stack gap="2">
      <TextInput
        label={label}
        maxLength={maxLength}
        value={draft}
        disabled={isDisabled}
        autoFocus
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          // Enter in a one-line box would press the form's own button: it puts the edit on the
          // card instead, as "Done" does.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          commit();
          setIsEditing(false);
        }}
      />
      {done}
    </Stack>
  );
}
