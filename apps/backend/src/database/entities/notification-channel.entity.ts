import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum NotificationChannelType {
  MS_TEAMS = 'MS_TEAMS',
  GENERIC_WEBHOOK = 'GENERIC_WEBHOOK',
  SMTP = 'SMTP',
}

@Entity('notification_channels')
export class NotificationChannel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 100 })
  slug: string;

  @Column({ length: 160 })
  name: string;

  @Column({ type: 'enum', enum: NotificationChannelType })
  type: NotificationChannelType;

  @Column({ name: 'is_enabled', default: true })
  isEnabled: boolean;

  @Column({ name: 'config_encrypted', type: 'text' })
  configEncrypted: string;

  @Column({ name: 'template_config', type: 'jsonb', default: () => "'{}'" })
  templateConfig: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
