import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SubTask } from '../models/subTask.entity';
import { TaskPhase } from '../models/taskPhase.entity';
import { TaskStatus } from '../types/enums';
import { AuditService } from './audit.service';
import { ProjectService } from './project.service';

@Injectable()
export class SubTaskService {
  constructor(
    @InjectRepository(SubTask) private readonly taskRepository: Repository<SubTask>,
    @InjectRepository(TaskPhase) private readonly phaseRepository: Repository<TaskPhase>,
    private readonly auditService: AuditService,
    private readonly projectService: ProjectService
  ) {}

  async findByPhase(phaseId: number) {
    return this.taskRepository.find({ where: { phaseId }, order: { id: 'ASC' } });
  }

  async create(payload: Partial<SubTask>, actorId = 1) {
    if (payload.phaseId && payload.ownerId) {
      const phase = await this.phaseRepository.findOneBy({ id: Number(payload.phaseId) });
      if (phase) {
        const isMember = await this.projectService.isProjectMember(phase.projectId, Number(payload.ownerId));
        const project = await this.projectService.findOne(phase.projectId);
        const isManager = project.managerId === Number(payload.ownerId);
        if (!isMember && !isManager) {
          throw new BadRequestException('该用户不是此项目成员，无法分配为子任务负责人');
        }
      }
    }
    const task = await this.taskRepository.save(this.taskRepository.create(payload));
    await this.auditService.record('subtask.create', 'SubTask', task.id, actorId, payload);
    return task;
  }

  async updateStatus(id: number, status: TaskStatus, actorId = 1) {
    const task = await this.taskRepository.findOneBy({ id });
    if (!task) {
      throw new NotFoundException('子任务不存在');
    }
    task.status = status;
    task.completedAt = status === TaskStatus.Done ? new Date().toISOString().slice(0, 10) : null;
    const updated = await this.taskRepository.save(task);
    await this.auditService.record('subtask.status.update', 'SubTask', id, actorId, { status });
    return updated;
  }

  async timesheet() {
    const tasks = await this.taskRepository.find({ relations: ['owner', 'phase'] });
    const rows = tasks.reduce<Record<number, { userId: number; userName: string; plannedHours: number; actualHours: number; utilization: number }>>(
      (acc, task) => {
        const key = task.ownerId;
        acc[key] ||= { userId: task.ownerId, userName: task.owner.name, plannedHours: 0, actualHours: 0, utilization: 0 };
        acc[key].plannedHours += Number(task.estimatedHours);
        acc[key].actualHours += Number(task.actualHours);
        acc[key].utilization = acc[key].plannedHours ? Math.round((acc[key].actualHours / acc[key].plannedHours) * 100) : 0;
        return acc;
      },
      {}
    );
    return Object.values(rows);
  }
}
