import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MaterialUsage } from '../models/materialUsage.entity';
import { Project } from '../models/project.entity';
import { ProjectMember } from '../models/projectMember.entity';
import { SubTask } from '../models/subTask.entity';
import { TaskPhase } from '../models/taskPhase.entity';
import { User } from '../models/user.entity';
import { ProjectStatus } from '../types/enums';
import { AuditService } from './audit.service';
import { ProjectService } from './project.service';

describe('ProjectService - 成员管理', () => {
  let service: ProjectService;
  let module: TestingModule;

  const mockProject = {
    id: 1,
    name: '测试项目',
    managerId: 100,
    status: ProjectStatus.InProgress
  } as Project;

  const mockManager = { id: 100, name: '项目经理' } as unknown as User;
  const mockForeman = { id: 200, name: '李工长' } as unknown as User;
  const mockWorker = { id: 300, name: '王工人' } as unknown as User;

  const mockMemberForeman = { id: 1, projectId: 1, userId: 200, user: mockForeman } as unknown as ProjectMember;
  const mockMemberWorker = { id: 2, projectId: 1, userId: 300, user: mockWorker } as unknown as ProjectMember;

  const mockPhases = [
    { id: 10, projectId: 1, name: '基础阶段', ownerId: 200 },
    { id: 11, projectId: 1, name: '主体阶段', ownerId: 300 }
  ] as unknown as TaskPhase[];

  const mockTasks = [
    { id: 100, phaseId: 10, name: '开挖', ownerId: 200 },
    { id: 101, phaseId: 10, name: '垫层', ownerId: 200 },
    { id: 102, phaseId: 11, name: '绑钢筋', ownerId: 300 },
    { id: 103, phaseId: 11, name: '支模板', ownerId: 200 }
  ] as unknown as SubTask[];

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        ProjectService,
        {
          provide: getRepositoryToken(Project),
          useClass: Repository
        },
        {
          provide: getRepositoryToken(ProjectMember),
          useClass: Repository
        },
        {
          provide: getRepositoryToken(TaskPhase),
          useClass: Repository
        },
        {
          provide: getRepositoryToken(SubTask),
          useClass: Repository
        },
        {
          provide: getRepositoryToken(MaterialUsage),
          useClass: Repository
        },
        {
          provide: getRepositoryToken(User),
          useClass: Repository
        },
        {
          provide: AuditService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) }
        }
      ]
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('removeMember - 移除成员时负责人转移', () => {
    it('移除不存在的成员应抛出 NotFoundException', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(null);

      await expect(service.removeMember(1, 999)).rejects.toThrow(NotFoundException);
    });

    it('尝试移除项目负责人应抛出 BadRequestException', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));

      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValue({ id: 99, projectId: 1, userId: 100 } as unknown as ProjectMember);
      jest.spyOn(projectRepo, 'findOneBy').mockResolvedValue(mockProject);

      await expect(service.removeMember(1, 100)).rejects.toThrow(BadRequestException);
      await expect(service.removeMember(1, 100)).rejects.toThrow('不能移除项目负责人');
    });

    it('移除工长：他负责的阶段和子任务应转移给项目经理', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));
      const phaseRepo = module.get<Repository<TaskPhase>>(getRepositoryToken(TaskPhase));
      const taskRepo = module.get<Repository<SubTask>>(getRepositoryToken(SubTask));
      const auditService = module.get<AuditService>(AuditService);

      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(mockMemberForeman);
      jest.spyOn(projectRepo, 'findOneBy').mockResolvedValueOnce(mockProject);

      const phaseFindSpy = jest
        .spyOn(phaseRepo, 'find')
        .mockResolvedValueOnce([mockPhases[0]])
        .mockResolvedValueOnce(mockPhases);

      const phaseSaveSpy = jest.spyOn(phaseRepo, 'save').mockImplementation((entities) => Promise.resolve(entities as any));

      const taskFindSpy = jest
        .spyOn(taskRepo, 'find')
        .mockResolvedValueOnce([mockTasks[0], mockTasks[1], mockTasks[3]]);

      const taskSaveSpy = jest.spyOn(taskRepo, 'save').mockImplementation((entities) => Promise.resolve(entities as any));

      const memberDeleteSpy = jest.spyOn(memberRepo, 'delete').mockResolvedValueOnce({ affected: 1, raw: {} } as any);

      const result = await service.removeMember(1, 200);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(1);
      expect(result.transferredTasks).toBe(3);

      expect(phaseFindSpy).toHaveBeenCalledTimes(2);
      expect(phaseSaveSpy).toHaveBeenCalledTimes(1);
      const savedPhases = phaseSaveSpy.mock.calls[0][0] as TaskPhase[];
      savedPhases.forEach((phase) => {
        expect(phase.ownerId).toBe(100);
      });

      expect(taskFindSpy).toHaveBeenCalledTimes(1);
      expect(taskSaveSpy).toHaveBeenCalledTimes(1);
      const savedTasks = taskSaveSpy.mock.calls[0][0] as SubTask[];
      savedTasks.forEach((task) => {
        expect(task.ownerId).toBe(100);
      });

      expect(memberDeleteSpy).toHaveBeenCalledWith(1);
      expect(auditService.record).toHaveBeenCalled();
    });

    it('移除工人：他负责的阶段和子任务应转移给项目经理，工长的任务不受影响', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));
      const phaseRepo = module.get<Repository<TaskPhase>>(getRepositoryToken(TaskPhase));
      const taskRepo = module.get<Repository<SubTask>>(getRepositoryToken(SubTask));

      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(mockMemberWorker);
      jest.spyOn(projectRepo, 'findOneBy').mockResolvedValueOnce(mockProject);

      const phaseFindSpy = jest
        .spyOn(phaseRepo, 'find')
        .mockResolvedValueOnce([mockPhases[1]])
        .mockResolvedValueOnce(mockPhases);

      const phaseSaveSpy = jest.spyOn(phaseRepo, 'save').mockImplementation((entities) => Promise.resolve(entities as any));

      const taskFindSpy = jest
        .spyOn(taskRepo, 'find')
        .mockResolvedValueOnce([mockTasks[2]]);

      jest.spyOn(taskRepo, 'save').mockImplementation((entities) => Promise.resolve(entities as any));
      jest.spyOn(memberRepo, 'delete').mockResolvedValueOnce({ affected: 1, raw: {} } as any);

      const result = await service.removeMember(1, 300);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(1);
      expect(result.transferredTasks).toBe(1);

      const savedPhases = phaseSaveSpy.mock.calls[0][0] as TaskPhase[];
      expect(savedPhases.length).toBe(1);
      expect(savedPhases[0].ownerId).toBe(100);
      expect(savedPhases[0].id).toBe(11);

      const callArgs = taskFindSpy.mock.calls[0][0] as any;
      expect(callArgs.where.ownerId).toBe(300);
    });

    it('移除无任何阶段和任务的成员，应只解除成员关系且转移数为 0', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));
      const phaseRepo = module.get<Repository<TaskPhase>>(getRepositoryToken(TaskPhase));
      const taskRepo = module.get<Repository<SubTask>>(getRepositoryToken(SubTask));

      const idleMember = { id: 5, projectId: 1, userId: 500 } as ProjectMember;
      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(idleMember);
      jest.spyOn(projectRepo, 'findOneBy').mockResolvedValueOnce(mockProject);

      const phaseFindSpy = jest
        .spyOn(phaseRepo, 'find')
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(mockPhases);

      const phaseSaveSpy = jest.spyOn(phaseRepo, 'save');
      const taskFindSpy = jest.spyOn(taskRepo, 'find').mockResolvedValueOnce([]);
      const taskSaveSpy = jest.spyOn(taskRepo, 'save');
      const memberDeleteSpy = jest.spyOn(memberRepo, 'delete').mockResolvedValueOnce({ affected: 1, raw: {} } as any);

      const result = await service.removeMember(1, 500);

      expect(result.success).toBe(true);
      expect(result.transferredPhases).toBe(0);
      expect(result.transferredTasks).toBe(0);

      expect(phaseSaveSpy).not.toHaveBeenCalled();
      expect(taskSaveSpy).not.toHaveBeenCalled();
      expect(memberDeleteSpy).toHaveBeenCalledWith(5);
    });

    it('项目不存在时移除成员应抛出 NotFoundException', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));

      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValue(mockMemberForeman);
      jest.spyOn(projectRepo, 'findOneBy').mockResolvedValue(null);

      await expect(service.removeMember(1, 200)).rejects.toThrow(NotFoundException);
      await expect(service.removeMember(1, 200)).rejects.toThrow('项目不存在');
    });
  });

  describe('addMember - 添加成员', () => {
    it('添加已存在的成员应抛出 BadRequestException', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));
      const userRepo = module.get<Repository<User>>(getRepositoryToken(User));

      jest.spyOn(projectRepo, 'findOne').mockResolvedValue(mockProject);
      jest.spyOn(userRepo, 'findOneBy').mockResolvedValue(mockForeman);
      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValue(mockMemberForeman);

      await expect(service.addMember(1, 200)).rejects.toThrow(BadRequestException);
      await expect(service.addMember(1, 200)).rejects.toThrow('该用户已在项目中');
    });

    it('添加不存在的用户应抛出 NotFoundException', async () => {
      const projectRepo = module.get<Repository<Project>>(getRepositoryToken(Project));
      const userRepo = module.get<Repository<User>>(getRepositoryToken(User));

      jest.spyOn(projectRepo, 'findOne').mockResolvedValue(mockProject);
      jest.spyOn(userRepo, 'findOneBy').mockResolvedValue(null);

      await expect(service.addMember(1, 999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('isProjectMember - 判断是否为项目成员', () => {
    it('成员存在时返回 true', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(mockMemberForeman);

      const result = await service.isProjectMember(1, 200);
      expect(result).toBe(true);
    });

    it('成员不存在时返回 false', async () => {
      const memberRepo = module.get<Repository<ProjectMember>>(getRepositoryToken(ProjectMember));
      jest.spyOn(memberRepo, 'findOneBy').mockResolvedValueOnce(null);

      const result = await service.isProjectMember(1, 999);
      expect(result).toBe(false);
    });
  });
});
