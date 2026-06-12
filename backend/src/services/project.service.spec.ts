import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../models/auditLog.entity';
import { Material } from '../models/material.entity';
import { MaterialUsage } from '../models/materialUsage.entity';
import { Project } from '../models/project.entity';
import { ProjectMember } from '../models/projectMember.entity';
import { SubTask } from '../models/subTask.entity';
import { TaskPhase } from '../models/taskPhase.entity';
import { User } from '../models/user.entity';
import { PhaseStatus, Priority, ProjectStatus, TaskStatus, UserRole } from '../types/enums';
import { AuditService } from './audit.service';
import { ProjectService } from './project.service';

describe('ProjectService - 成员管理', () => {
  let module: TestingModule;
  let service: ProjectService;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'sqlite',
          database: ':memory:',
          entities: [
            Project,
            ProjectMember,
            User,
            TaskPhase,
            SubTask,
            Material,
            MaterialUsage,
            AuditLog
          ],
          synchronize: true,
          logging: false
        }),
        TypeOrmModule.forFeature([
          Project,
          ProjectMember,
          User,
          TaskPhase,
          SubTask,
          Material,
          MaterialUsage,
          AuditLog
        ])
      ],
      providers: [ProjectService, AuditService]
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  afterAll(async () => {
    await module.close();
  });

  describe('removeMember - 移除成员时负责人转移', () => {
    let managerId: number;
    let foremanId: number;
    let workerId: number;
    let projectId: number;
    let phase1Id: number;
    let phase2Id: number;

    beforeEach(async () => {
      const userRepo = module.get('UserRepository');
      const projectRepo = module.get('ProjectRepository');
      const phaseRepo = module.get('TaskPhaseRepository');
      const taskRepo = module.get('SubTaskRepository');
      const memberRepo = module.get('ProjectMemberRepository');

      await memberRepo.clear();
      await taskRepo.clear();
      await phaseRepo.clear();
      await projectRepo.clear();
      await userRepo.clear();

      const [manager, foreman, worker] = await userRepo.save([
        { name: '项目经理', email: 'pm@test.com', role: UserRole.ProjectManager },
        { name: '现场工长', email: 'fm@test.com', role: UserRole.Foreman },
        { name: '工人小赵', email: 'wk@test.com', role: UserRole.Worker }
      ]);
      managerId = manager.id;
      foremanId = foreman.id;
      workerId = worker.id;

      const project = await projectRepo.save(
        projectRepo.create({
          name: '测试项目',
          address: '测试地址',
          contractAmount: '1000000.00',
          startDate: '2026-01-01',
          plannedEndDate: '2026-12-31',
          status: ProjectStatus.InProgress,
          progress: 50,
          managerId
        })
      );
      projectId = project.id;

      await memberRepo.save([
        { projectId, userId: foremanId },
        { projectId, userId: workerId }
      ]);

      const [phase1, phase2] = await phaseRepo.save([
        {
          projectId,
          name: '阶段一（工长负责）',
          plannedStartDate: '2026-01-01',
          plannedEndDate: '2026-03-31',
          percentComplete: 60,
          ownerId: foremanId,
          priority: Priority.High,
          status: PhaseStatus.InProgress
        },
        {
          projectId,
          name: '阶段二（工人负责）',
          plannedStartDate: '2026-04-01',
          plannedEndDate: '2026-06-30',
          percentComplete: 20,
          ownerId: workerId,
          priority: Priority.Medium,
          status: PhaseStatus.InProgress
        }
      ]);
      phase1Id = phase1.id;
      phase2Id = phase2.id;

      await taskRepo.save([
        {
          phaseId: phase1Id,
          name: '工长任务1',
          ownerId: foremanId,
          estimatedHours: '10.00',
          actualHours: '5.00',
          status: TaskStatus.InProgress
        },
        {
          phaseId: phase1Id,
          name: '工长任务2',
          ownerId: foremanId,
          estimatedHours: '8.00',
          actualHours: '0.00',
          status: TaskStatus.Todo
        },
        {
          phaseId: phase2Id,
          name: '工人任务1',
          ownerId: workerId,
          estimatedHours: '20.00',
          actualHours: '10.00',
          status: TaskStatus.Review
        },
        {
          phaseId: phase2Id,
          name: '工人任务2',
          ownerId: workerId,
          estimatedHours: '15.00',
          actualHours: '0.00',
          status: TaskStatus.Todo
        },
        {
          phaseId: phase2Id,
          name: '工长在阶段二的任务',
          ownerId: foremanId,
          estimatedHours: '6.00',
          actualHours: '2.00',
          status: TaskStatus.InProgress
        }
      ]);
    });

    it('移除不存在的成员应抛出 NotFoundException', async () => {
      await expect(service.removeMember(projectId, 99999)).rejects.toThrow(NotFoundException);
    });

    it('尝试移除项目负责人应抛出 BadRequestException', async () => {
      await expect(service.removeMember(projectId, managerId)).rejects.toThrow(BadRequestException);
    });

    it('移除工长：他负责的阶段和子任务应转移给项目经理', async () => {
      const result = await service.removeMember(projectId, foremanId);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(1);
      expect(result.transferredTasks).toBe(3);

      const phaseRepo = module.get('TaskPhaseRepository');
      const taskRepo = module.get('SubTaskRepository');
      const memberRepo = module.get('ProjectMemberRepository');

      const phase1 = await phaseRepo.findOneBy({ id: phase1Id });
      expect(phase1.ownerId).toBe(managerId);

      const phase1Tasks = await taskRepo.find({ where: { phaseId: phase1Id, ownerId: foremanId } });
      expect(phase1Tasks.length).toBe(0);

      const foremanTasks = await taskRepo.find({ where: { phaseId: [phase1Id, phase2Id] as any, ownerId: foremanId } });
      expect(foremanTasks.length).toBe(0);

      const managerTasksPhase1 = await taskRepo.find({ where: { phaseId: phase1Id, ownerId: managerId } });
      expect(managerTasksPhase1.length).toBe(2);

      const managerTaskInPhase2 = await taskRepo.find({
        where: { phaseId: phase2Id, name: '工长在阶段二的任务', ownerId: managerId }
      });
      expect(managerTaskInPhase2.length).toBe(1);

      const foremanMembership = await memberRepo.findOneBy({ projectId, userId: foremanId });
      expect(foremanMembership).toBeNull();

      const workerMembership = await memberRepo.findOneBy({ projectId, userId: workerId });
      expect(workerMembership).not.toBeNull();

      const phase2 = await phaseRepo.findOneBy({ id: phase2Id });
      expect(phase2.ownerId).toBe(workerId);
    });

    it('移除工人：他负责的阶段和子任务应转移给项目经理，工长的任务不受影响', async () => {
      const result = await service.removeMember(projectId, workerId);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(1);
      expect(result.transferredTasks).toBe(2);

      const phaseRepo = module.get('TaskPhaseRepository');
      const taskRepo = module.get('SubTaskRepository');
      const memberRepo = module.get('ProjectMemberRepository');

      const phase2 = await phaseRepo.findOneBy({ id: phase2Id });
      expect(phase2.ownerId).toBe(managerId);

      const phase1 = await phaseRepo.findOneBy({ id: phase1Id });
      expect(phase1.ownerId).toBe(foremanId);

      const foremanTasks = await taskRepo.find({ where: { phaseId: [phase1Id, phase2Id] as any, ownerId: foremanId } });
      expect(foremanTasks.length).toBe(3);

      const workerTasks = await taskRepo.find({ where: { phaseId: [phase1Id, phase2Id] as any, ownerId: workerId } });
      expect(workerTasks.length).toBe(0);

      const managerTasksInPhase2 = await taskRepo.find({ where: { phaseId: phase2Id, ownerId: managerId } });
      expect(managerTasksInPhase2.length).toBe(2);

      const workerMembership = await memberRepo.findOneBy({ projectId, userId: workerId });
      expect(workerMembership).toBeNull();

      const foremanMembership = await memberRepo.findOneBy({ projectId, userId: foremanId });
      expect(foremanMembership).not.toBeNull();
    });

    it('连续移除两个成员，所有责任都正确转移', async () => {
      await service.removeMember(projectId, foremanId);
      const result2 = await service.removeMember(projectId, workerId);

      expect(result2.transferredPhases).toBe(1);
      expect(result2.transferredTasks).toBe(2);

      const phaseRepo = module.get('TaskPhaseRepository');
      const taskRepo = module.get('SubTaskRepository');
      const memberRepo = module.get('ProjectMemberRepository');

      const phases = await phaseRepo.find({ where: { projectId } });
      phases.forEach((phase: TaskPhase) => {
        expect(phase.ownerId).toBe(managerId);
      });

      const tasks = await taskRepo.find({ where: { phaseId: [phase1Id, phase2Id] as any } });
      tasks.forEach((task: SubTask) => {
        expect(task.ownerId).toBe(managerId);
      });

      const members = await memberRepo.find({ where: { projectId } });
      expect(members.length).toBe(0);
    });

    it('移除无任何阶段和任务的成员，应只解除成员关系', async () => {
      const userRepo = module.get('UserRepository');
      const memberRepo = module.get('ProjectMemberRepository');

      const extraUser = await userRepo.save({
        name: '闲人一个',
        email: 'idle@test.com',
        role: UserRole.Worker
      });
      await memberRepo.save({ projectId, userId: extraUser.id });

      const result = await service.removeMember(projectId, extraUser.id);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(0);
      expect(result.transferredTasks).toBe(0);

      const membership = await memberRepo.findOneBy({ projectId, userId: extraUser.id });
      expect(membership).toBeNull();
    });
  });
});
