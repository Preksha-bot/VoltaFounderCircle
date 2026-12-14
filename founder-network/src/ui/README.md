# `src/ui`: the shared components

Every screen of the Founders Circle prototype is built from these parts. They are presentational
only: no data access, no feature knowledge, and **no on-screen wording of their own**. Text
arrives as props from a feature's `copy.ts`.

```tsx
import { Button, Card, Stack, Text } from '@/ui';
```

## Rules for using them

- Import from `@/ui`, never from a file inside it.
- No component takes `className` or `style`. Lay things out with `Stack` and `Inline`; if a
  feature truly needs its own CSS, write a CSS Module beside the feature's component and use the
  tokens listed at the end of this file. No colour or pixel literal where a token exists.
- Server Components by default. Only `ChoiceGroup`, `TextArea` and `CopyButton` are Client
  Components (`'use client'`). The others carry no directive, so they work in both: pass an event
  handler (`onClick`, `onChange`) only when the file you are in is itself a Client Component.
- `?` marks an optional prop. A prop typed `ReactNode` takes text or elements.
- Every control is keyboard operable and has a visible focus outline. On a touch screen, or any
  window narrower than 760px, every control is at least 44px tall; on a wide, mouse-driven screen
  it takes the Founder OS's compact height (buttons 36 / 32 / 28px, inputs 38px, tabs 30px).
- Everything works at 360px wide. Rows wrap; nothing scrolls sideways except a wide `Table`,
  inside its own frame.

## The components

### Actions

| Component    | What it is for                                                                                          | Props                                                                                                                                                                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`     | Any action. Renders a `<button>`. `type` defaults to `"button"`: pass `type="submit"` to submit a form. | `variant?: 'primary' \| 'secondary' \| 'quiet' \| 'danger' \| 'link'` (default `secondary`), `size?: 'md' \| 'sm' \| 'xs'`, `fullWidth?: boolean`, `pending?: boolean`, `pendingLabel?: string`, `children`, plus any native button attribute (`onClick`, `type`, `name`, `value`, `disabled`, `formAction`, `aria-*`, `ref`) |
| `LinkButton` | Navigation drawn as a button: another page, or an outside tool opened as a link. Renders `next/link`.   | `href: string`, `variant?` and `size?` as `Button`, `fullWidth?: boolean`, `opensInNewTab?: boolean`, `ariaLabel?: string`, `children`                                                                                                                                                                                        |
| `CopyButton` | Copies text to the clipboard and shows and announces the result beside the button. Client Component.    | `text: string`, `label: string`, `copiedLabel: string`, `failedLabel: string` (all three from the feature's `copy.ts`), `variant?` (default `secondary`), `size?` (default `sm`), `onCopied?: () => void`                                                                                                                     |
| `BackLink`   | The small "back to …" link above a page title. Pass it to `PageHeader`'s `back`.                        | `href: string`, `children`                                                                                                                                                                                                                                                                                                    |

`pending` disables the button, sets `aria-busy`, and shows `pendingLabel` if given. The `link`
variant is a `<button>` that reads as a text link ("Change", "Use my own words", "+ Add another
blocker"). For a real link inside text, use a plain `<Link>`: links are styled globally.

### Layout

| Component        | What it is for                                                                                                    | Props                                                                                                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PageContainer`  | The centred column a page's content sits in, inside the shell. A `div`: the shell owns `<main>`.                  | `width?: 'default' \| 'narrow' \| 'wide'` (880 / 688 / 1080px), `children`                                                                                                                                                                                                 |
| `PageHeader`     | The page's one `<h1>`, with a lead line and actions.                                                              | `title: string`, `lead?: ReactNode`, `actions?: ReactNode`, `back?: ReactNode`                                                                                                                                                                                             |
| `SectionHeading` | A heading inside a page: a section title, or the tiny upper-case label over a group of cards.                     | `level?: 2 \| 3 \| 4` (default 2), `variant?: 'section' \| 'label'`, `id?: string`, `aside?: ReactNode`, `actions?: ReactNode`, `children`                                                                                                                                 |
| `Card`           | The bordered container. `section` = padded white card, `item` = list-item card, `quiet` = grey own-blocker panel. | `variant?: 'section' \| 'item' \| 'quiet'`, `as?: 'div' \| 'section' \| 'article' \| 'li'`, `heading?: ReactNode`, `headingLevel?: 2 \| 3 \| 4`, `headingActions?: ReactNode`, `footer?: ReactNode`, `children`                                                            |
| `Stack`          | Children in a column with one gap.                                                                                | `gap?: SpaceStep` (default `'4'`), `align?: 'stretch' \| 'start' \| 'center' \| 'end'`, `as?: 'div' \| 'ul' \| 'ol'`, `children`                                                                                                                                           |
| `Inline`         | Children in a row with one gap, wrapping when out of room.                                                        | `gap?: SpaceStep` (default `'2'`), `align?: 'start' \| 'center' \| 'end' \| 'baseline'` (default `center`), `justify?: 'start' \| 'center' \| 'end' \| 'between'`, `wrap?: boolean` (default `true`), `grow?: boolean`, `as?: 'div' \| 'span' \| 'ul' \| 'ol'`, `children` |
| `Divider`        | A hairline between two parts of a card or page.                                                                   | none                                                                                                                                                                                                                                                                       |
| `ConfirmLayout`  | The bare centred page of the three no-login email Confirm pages. Renders `<main>`; no shell, no script.           | `title: string`, `children` (the one line), `action?: ReactNode` (the one button), `footer?: ReactNode`                                                                                                                                                                    |

`SpaceStep` is `'0' | '1' | '1h' | '2' | '2h' | '3' | '3h' | '4' | '5' | '6' | '7'`: the
`--space-*` token of the same name (4, 6, 8, 10, 12, 14, 16, 20, 24, 28px). `Stack` and `Inline`
rendered as `ul` or `ol` drop the bullets and keep the list role; their children must be `li`
(`<Card as="li">`). `Inline grow` makes the children share the width equally.

### Forms

| Component     | What it is for                                                                                                              | Props                                                                                                                                                                                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TextInput`   | A one-line field with label, hint and error.                                                                                | `label: ReactNode`, `labelHidden?: boolean`, `optionalMark?: string`, `hint?: ReactNode`, `error?: ReactNode`, plus any native input attribute (`name`, `type`, `value`, `defaultValue`, `onChange`, `required`, `autoComplete`, `maxLength`, `ref`)                            |
| `TextArea`    | A multi-line field with label, hint, error and a character counter. Client Component.                                       | `label`, `labelHidden?`, `optionalMark?`, `hint?`, `error?` as `TextInput`, `maxLength?: number`, plus any native textarea attribute except `ref` (`name`, `value`, `defaultValue`, `onChange`, `required`, `rows` (default 4), `autoFocus`)                                    |
| `Select`      | A drop-down list with label, hint and error. Options may be grouped (broad topic, then its specific topics).                | `label: ReactNode`, `labelHidden?: boolean`, `hint?: ReactNode`, `error?: ReactNode`, `options: readonly (SelectOption \| SelectOptionGroup)[]`, `emptyOptionLabel?: string`, plus any native select attribute (`name`, `value`, `defaultValue`, `onChange`, `required`, `ref`) |
| `ChoiceGroup` | Equal-width buttons of which one can be selected and **none is pre-selected**. A radio group. Controlled. Client Component. | `legend: string`, `legendHidden?: boolean`, `options: readonly ChoiceOption<Value>[]`, `value: Value \| null`, `onChange: (value: Value) => void`, `name?: string`, `hint?: ReactNode`, `error?: ReactNode`, `disabled?: boolean`, `orientation?: 'horizontal' \| 'vertical'`   |
| `Switch`      | An on/off setting. A native checkbox with the `switch` role, so it works in a plain form.                                   | `label: ReactNode`, `hint?: ReactNode`, plus any native checkbox attribute (`name`, `checked`, `defaultChecked`, `onChange`, `disabled`, `value`, `ref`)                                                                                                                        |
| `Field`       | The label + hint + error frame, for wrapping a control of your own. The three text controls above already include it.       | `controlId: string`, `label: ReactNode`, `labelHidden?: boolean`, `optionalMark?: string`, `hint?: ReactNode`, `error?: ReactNode`, `footnote?: ReactNode`, `children`                                                                                                          |

- `SelectOption` is `{ value: string; label: string; disabled?: boolean }`; `SelectOptionGroup`
  is `{ label: string; options: readonly SelectOption[] }`. `emptyOptionLabel` adds a first
  option with value `""`.
- `ChoiceOption<Value>` is `{ value: Value; label: string; description?: string }`, with `Value`
  a string-literal union. `value={null}` means nothing chosen. With `name`, the selected value is
  submitted through a hidden input. Arrow, Home and End keys move focus **without selecting**;
  Space or Enter (or a click) selects. That is deliberate: some of these choices save on
  selection. `horizontal` stacks under 760px.
- The **hint** is always visible, above the control. It is not a placeholder. The **error** is
  shown under the control with an icon and announced (`role="alert"`); passing `error` also marks
  the control `aria-invalid`. Pass `undefined`, not `''`, when there is no error.
- `TextArea` with `maxLength` stops typing at the limit and shows a counter ("120 / 500") that
  is read with the box. It works controlled (`value` + `onChange`) or uncontrolled.
- With `Field`, give your control `id={controlId}` and
  `aria-describedby={fieldDescribedBy(controlId, { hasHint, hasError })}`. `fieldHintId` and
  `fieldErrorId` are exported too.

### Text and labels

| Component        | What it is for                                                                            | Props                                                                                                                                                                                                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Text`           | A run of text in one of the product's sizes and tones.                                    | `as?: 'p' \| 'span' \| 'div'` (default `p`), `size?: 'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl'` (12 / 13 / 14 / 15 / 17px, default `md`), `tone?: 'default' \| 'soft' \| 'muted' \| 'faint'`, `weight?: 'regular' \| 'medium' \| 'semibold'`, `preserveLineBreaks?: boolean`, `children` |
| `TopicLabel`     | A topic written "Broad › Specific", as inline text.                                       | `broad: string`, `specific?: string`, `look?: 'inherit' \| 'strong'` (default `inherit`)                                                                                                                                                                                            |
| `Tag`            | An outlined pill for what something is about. Wrap a `TopicLabel` in it for a topic pill. | `children`                                                                                                                                                                                                                                                                          |
| `Badge`          | A small pill for a state or a count.                                                      | `tone?: 'neutral' \| 'outline' \| 'dark' \| 'success' \| 'warning' \| 'danger'` (default `neutral`), `children`                                                                                                                                                                     |
| `VisuallyHidden` | Text only a screen reader gets.                                                           | `as?: 'span' \| 'div'`, `children`                                                                                                                                                                                                                                                  |
| `Icon`           | One of the kit's line icons. Hidden from screen readers unless `label` is given.          | `name: 'check' \| 'info' \| 'warning' \| 'error' \| 'arrow-left' \| 'thumbs-up'`, `size?: 16 \| 20`, `label?: string`                                                                                                                                                               |

Use `Text preserveLineBreaks` for anything a founder typed (a blocker's wording, a reply, a
"What helped?" line). `size="lg"` is a blocker's text in a list; `size="xl"` is the same text on
the blocker's own page.

`TopicLabel look="strong"` is 14px and bold in the main text colour, whatever surrounds it: a
card's topic line. With the default look the label takes the size, weight, style and colour of
the text around it, and only its "›" is toned down. That is how the founder's own blocker views
write the topic and who sees it in one bold italic line (ASSUMPTIONS B20): the line's look is in
`src/features/blockers/components/OwnBlocker.module.css`, not in this folder.

### Messages

| Component       | What it is for                                                                                                                       | Props                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `Notice`        | A boxed message with an icon. `error` is `role="alert"`; `info`, `success` and `warning` are `role="status"`.                        | `tone?: 'info' \| 'success' \| 'warning' \| 'error'` (default `info`), `title?: string`, `action?: ReactNode`, `children` |
| `InlineMessage` | One small line of supporting text. `error` is `role="alert"`, `success` is `role="status"`, `muted` and `warning` have no live role. | `tone?: 'muted' \| 'success' \| 'warning' \| 'error'` (default `muted`), `children`                                       |
| `EmptyState`    | What a list shows when it is empty.                                                                                                  | `title: string`, `children?: ReactNode`, `action?: ReactNode`                                                             |
| `CopyableText`  | Text in a quiet box with a Copy button that announces "Copied".                                                                      | `text: string`, `copyLabel: string`, `copiedLabel: string`, `failedLabel: string`, `onCopied?: () => void`                |

### Data

| Component        | What it is for                                                                                   | Props                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Tabs`           | Tabs that are links (the network page's `?tab=`). A `<nav>` with `aria-current` on the open tab. | `label: string` (names the nav), `items: readonly TabItem[]`, `currentId: string`                                                                                        |
| `DefinitionList` | Rows of "name: value", each with an optional control at the right.                               | `items: readonly DefinitionItem[]`                                                                                                                                       |
| `Table`          | A read-only table for the staff dashboard. Scrolls sideways in its own frame when narrow.        | `caption: string`, `captionHidden?: boolean`, `columns: readonly TableColumn<Row>[]`, `rows: readonly Row[]`, `rowKey: (row: Row) => string`, `emptyMessage?: ReactNode` |
| `StatTile`       | One number with its label, for a row of counts.                                                  | `label: string`, `value: number \| string`, `hint?: string`                                                                                                              |

- `TabItem` is `{ id: string; href: string; label: string; count?: number }`. The page reads
  `?tab=` and renders the matching panel under the tabs; `Tabs` renders no panel.
- `DefinitionItem` is `{ term: string; description: ReactNode; action?: ReactNode }`. `term`
  must be unique within the list.
- `TableColumn<Row>` has `id: string`, `header: string`, `cell: (row: Row) => ReactNode`,
  `align?: 'start' | 'end'` and `isRowHeader?: boolean`. The `cell` functions cannot cross from
  the server to the browser as props, so write the columns in the file that renders the `Table`.
  That is a Server Component, unless the rows change in the browser: the staff dashboard's table
  is narrowed by a search, so a Client Component renders it, with the columns in its own module.

## Usage examples

```tsx
// Button
<Button variant="primary" type="submit" pending={isSaving} pendingLabel={copy.saving}>
  {copy.submit}
</Button>
```

```tsx
// LinkButton
<LinkButton href="/network/past">{copy.pastBlockers}</LinkButton>
<LinkButton href={slackUrl} opensInNewTab>{copy.messageOnSlack(name)}</LinkButton>
```

```tsx
// CopyButton, CopyableText
<CopyableText text={message} copyLabel={copy.copy} copiedLabel={copy.copied} failedLabel={copy.copyFailed} />
<CopyButton
  text={message}
  label={copy.copyMessage}
  copiedLabel={copy.copied}
  failedLabel={copy.copyFailed}
  onCopied={recordTap}
/>
```

```tsx
// PageContainer, PageHeader, BackLink
<PageContainer width="narrow">
  <PageHeader
    title={copy.title}
    lead={copy.intro}
    back={<BackLink href="/network">{copy.back}</BackLink>}
  />
</PageContainer>
```

```tsx
// SectionHeading
<SectionHeading>{copy.yourBlockers}</SectionHeading>
<SectionHeading level={3} variant="label">{copy.beenThereGroup}</SectionHeading>
```

```tsx
// Card
<Card variant="quiet">…</Card>
<Card heading={copy.heading} footer={<Button variant="primary">{copy.submit}</Button>}>…</Card>
```

```tsx
// Stack, Inline, Divider
<Stack as="ul" gap="2h">
  <Card as="li" variant="item">
    <Inline justify="between" wrap={false}>
      …
    </Inline>
  </Card>
</Stack>
```

```tsx
// ConfirmLayout
<ConfirmLayout
  title={copy.title}
  action={
    <form action={confirm}>
      <Button variant="primary" type="submit" fullWidth>
        {copy.confirm}
      </Button>
    </form>
  }
>
  {copy.answerLine}
</ConfirmLayout>
```

```tsx
// TextInput
<TextInput label={copy.search} name="q" type="search" defaultValue={query} />
```

```tsx
// TextArea
<TextArea
  label={copy.anythingNew}
  hint={copy.hint}
  name="text"
  maxLength={MAX_LENGTH}
  value={text}
  onChange={(event) => setText(event.currentTarget.value)}
  error={error}
/>
```

```tsx
// Select
<Select
  label={copy.topic}
  name="topic"
  defaultValue={topicId}
  emptyOptionLabel={copy.allTopics}
  options={[
    { label: 'Sales', options: [{ value: 'first-customer', label: 'First paying customer' }] },
  ]}
/>
```

```tsx
// ChoiceGroup
<ChoiceGroup<SharingChoice>
  legend={copy.whoSeesThis}
  name="sharingChoice"
  value={choice}
  onChange={setChoice}
  options={[
    { value: 'volta_only', label: copy.onlyVolta },
    { value: 'without_name', label: copy.withoutName },
  ]}
/>
```

```tsx
// Switch
<Switch label={copy.wholeEmail} name="digestEnabled" defaultChecked={settings.digestEnabled} />
```

```tsx
// Field (only around a control of your own)
<Field controlId={id} label={copy.label} hint={copy.hint}>
  <MyControl id={id} aria-describedby={fieldDescribedBy(id, { hasHint: true, hasError: false })} />
</Field>
```

```tsx
// Text, TopicLabel, Tag, Badge
<Text size="lg">{blocker.headline}</Text>
<Tag><TopicLabel broad={topic.broad} specific={topic.specific} /></Tag>
<Text size="xs" tone="muted">{copy.sharedAgo(age)}</Text> <Badge tone="success">{copy.solved}</Badge>
```

```tsx
// VisuallyHidden, Icon
<Icon name="check" /> <VisuallyHidden>{copy.selected}</VisuallyHidden>
```

```tsx
// Notice, InlineMessage, EmptyState
<Notice tone="warning">{copy.mayBeRecognised}</Notice>
<InlineMessage>{copy.whoCanReadThis}</InlineMessage>
<EmptyState title={copy.noneYet} action={<LinkButton href="/network/blockers/new">{copy.add}</LinkButton>} />
```

```tsx
// Tabs
<Tabs
  label={copy.tabsLabel}
  currentId={tab}
  items={[{ id: 'help', href: '/network?tab=help', label: copy.howCanIHelp, count: 2 }]}
/>
```

```tsx
// DefinitionList
<DefinitionList
  items={[
    {
      term: copy.howToReach,
      description: contact,
      action: <Button variant="link">{copy.change}</Button>,
    },
  ]}
/>
```

```tsx
// Table, StatTile
<Inline gap="3" align="start"><StatTile label={copy.open} value={counts.open} /></Inline>
<Table caption={copy.caption} rows={rows} rowKey={(row) => row.id}
  columns={[{ id: 'topic', header: copy.topic, cell: (row) => row.topicName, isRowHeader: true }]} />
```

## Design tokens

Defined on `:root` in `src/app/globals.css`, from the look of the stand-in Founder OS (spec 09,
Part B). Light theme only.

| Group           | Tokens                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces        | `--color-surface` (white: main pane, cards), `--color-surface-quiet` (body, sidebar, quiet panels), `--color-surface-soft` (hover, tab strip), `--color-surface-hover` (menu hover), `--color-surface-active` (current menu item)                                               |
| Text            | `--color-text`, `--color-text-soft` (body copy in notes), `--color-text-muted` (secondary), `--color-text-faint` (tertiary, tiny labels)                                                                                                                                        |
| Borders         | `--color-border` (hairline), `--color-border-strong` (dashed borders, link underline), `--color-border-hover` (hovered or focused control)                                                                                                                                      |
| Brand           | `--color-primary`, `--color-primary-hover`, `--color-on-primary`                                                                                                                                                                                                                |
| Focus           | `--color-focus` (the 2px outline), `--color-focus-ring` (the soft ring on inputs)                                                                                                                                                                                               |
| Danger          | `--color-danger`, `--color-danger-text`, `--color-danger-surface`, `--color-danger-border`                                                                                                                                                                                      |
| Warning         | `--color-warning`, `--color-warning-text`, `--color-warning-icon`, `--color-warning-surface`, `--color-warning-border`                                                                                                                                                          |
| Success         | `--color-success`, `--color-success-text`, `--color-success-surface`, `--color-success-border`                                                                                                                                                                                  |
| Info            | `--color-info-surface`, `--color-info-border` (the blue "pending" box)                                                                                                                                                                                                          |
| Font families   | `--font-sans` (system stack, Inter first if installed), `--font-mono`                                                                                                                                                                                                           |
| Font sizes      | `--font-size-2xs` 11px, `--font-size-xs` 12, `--font-size-sm` 13, `--font-size-md` 14 (body), `--font-size-lg` 15, `--font-size-xl` 16, `--font-size-2xl` 17, `--font-size-title` 24, `--font-size-stat` 26, `--font-size-control` (typed text: 16px on touch, 14px on desktop) |
| Font weights    | `--font-weight-regular` 400, `--font-weight-medium` 500, `--font-weight-semibold` 600, `--font-weight-bold` 700                                                                                                                                                                 |
| Line and letter | `--line-height-body` 1.5, `--line-height-tight` 1.3, `--line-height-title` 1.2, `--letter-spacing-title`, `--letter-spacing-label`                                                                                                                                              |
| Spacing         | `--space-1` 4px, `--space-1h` 6, `--space-2` 8, `--space-2h` 10, `--space-3` 12, `--space-3h` 14, `--space-4` 16, `--space-5` 20, `--space-6` 24, `--space-7` 28, `--space-9` 36                                                                                                |
| Radii           | `--radius-xs` 4px, `--radius-sm` 6, `--radius-md` 8, `--radius-lg` 10, `--radius-xl` 12, `--radius-pill`                                                                                                                                                                        |
| Shadows         | `--shadow-sm` (cards, inputs), `--shadow-lg` (menus), `--shadow-knob` (the switch)                                                                                                                                                                                              |
| Layout          | `--layout-page` 880px, `--layout-page-narrow` 688, `--layout-page-wide` 1080, `--layout-confirm` 440, `--layout-sidebar` 208, `--layout-sidebar-drawer` 232, `--layout-topbar` 48, `--layout-page-padding-inline`, `--layout-page-padding-top`, `--layout-page-padding-bottom`  |
| Controls        | `--control-height-md` 36px, `--control-height-sm` 32, `--control-height-xs` 28, `--control-height-input` 38, `--control-height-tab` 30, `--control-height-textarea` 72, `--target-min` (44px on touch or under 760px, else 0)                                                   |
| Other           | `--border-hairline` 1px, `--opacity-disabled` 0.45, `--duration-fast` 0.12s                                                                                                                                                                                                     |

Breakpoints cannot be tokens: write modules mobile-first and add `@media (min-width: 760px)` for
the wide layout (900px is the second breakpoint the old look used). For a control of your own,
`min-height: max(var(--control-height-md), var(--target-min))` gives the same touch-target rule
as the kit.

`globals.css` also sets the base styles: the body font and background, `h1` to `h6`, underlined
links, the `:focus-visible` outline, and no motion under `prefers-reduced-motion`.

## Display helpers

Not part of this folder, but used with it: `src/lib/format.ts` has `formatDate`,
`formatShortMonth`, `formatMonth`, `timeAgo`, `pluralise` and `firstName`. They are pure and
never read the clock: pass `now` in.
