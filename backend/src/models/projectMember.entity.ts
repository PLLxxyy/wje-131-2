import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Project } from './project.entity';
import { User } from './user.entity';

@Entity('project_members')
export class ProjectMember {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, (project) => project.members, { onDelete: 'CASCADE' })
  project: Project;

  @Column()
  userId: number;

  @ManyToOne(() => User, (user) => user.projectMemberships, { onDelete: 'CASCADE', eager: true })
  user: User;

  @CreateDateColumn()
  joinedAt: Date;
}
