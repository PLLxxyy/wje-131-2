import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../models/auditLog.entity';
import { MaterialUsage } from '../models/materialUsage.entity';
import { Project } from '../models/project.entity';
import { ProjectMember } from '../models/projectMember.entity';
import { SubTask } from '../models/subTask.entity';
import { TaskPhase } from '../models/taskPhase.entity';
import { User } from '../models/user.entity';
import { ProjectController } from '../controllers/project.controller';
import { AuditService } from '../services/audit.service';
import { ProjectService } from '../services/project.service';

@Module({
  imports: [TypeOrmModule.forFeature([Project, ProjectMember, User, MaterialUsage, AuditLog, TaskPhase, SubTask])],
  controllers: [ProjectController],
  providers: [ProjectService, AuditService],
  exports: [ProjectService]
})
export class ProjectRoutesModule {}
