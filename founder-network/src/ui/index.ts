/**
 * The shared presentational components: the public surface of `src/ui`.
 *
 * Features and pages import from `@/ui` only. Each component is documented in `README.md`
 * beside this file. Nothing here reads data, knows a feature, or holds on-screen wording:
 * text arrives as props from a feature's `copy.ts`.
 */

export { BackLink, type BackLinkProps } from './BackLink';
export { Badge, type BadgeProps, type BadgeTone } from './Badge';
export { Button, type ButtonProps } from './Button';
export type { ButtonSize, ButtonVariant } from './button-style';
export { Card, type CardProps } from './Card';
export { ChoiceGroup, type ChoiceGroupProps, type ChoiceOption } from './ChoiceGroup';
export { ConfirmLayout, type ConfirmLayoutProps } from './ConfirmLayout';
export { CopyableText, type CopyableTextProps } from './CopyableText';
export { CopyButton, type CopyButtonProps } from './CopyButton';
export { DefinitionList, type DefinitionItem, type DefinitionListProps } from './DefinitionList';
export { Divider } from './Divider';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { Field, type FieldProps } from './Field';
export {
  fieldDescribedBy,
  fieldErrorId,
  fieldHintId,
  type FieldDescriptionParts,
} from './field-ids';
export { Icon, type IconName, type IconProps } from './Icon';
export { Inline, type InlineProps } from './Inline';
export { InlineMessage, type InlineMessageProps, type InlineMessageTone } from './InlineMessage';
export { LinkButton, type LinkButtonProps } from './LinkButton';
export { NotAvailableNotice, type NotAvailableNoticeProps } from './NotAvailableNotice';
export { Notice, type NoticeProps, type NoticeTone } from './Notice';
export { PageContainer, type PageContainerProps } from './PageContainer';
export { PageHeader, type PageHeaderProps } from './PageHeader';
export { SectionHeading, type SectionHeadingProps } from './SectionHeading';
export { Select, type SelectOption, type SelectOptionGroup, type SelectProps } from './Select';
export type { SpaceStep } from './space';
export { Stack, type StackProps } from './Stack';
export { StatTile, type StatTileProps } from './StatTile';
export { Switch, type SwitchProps } from './Switch';
export { Table, type TableColumn, type TableProps } from './Table';
export { Tabs, type TabItem, type TabsProps } from './Tabs';
export { Tag, type TagProps } from './Tag';
export { Text, type TextProps } from './Text';
export { TextArea, type TextAreaProps } from './TextArea';
export { TextInput, type TextInputProps } from './TextInput';
export { TopicLabel, type TopicLabelProps } from './TopicLabel';
export { VisuallyHidden, type VisuallyHiddenProps } from './VisuallyHidden';
