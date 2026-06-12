import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../models/auditLog.entity';
import { TaskPhase } from '../models/taskPhase.entity';
import { TaskPhaseController } from '../controllers/taskPhase.controller';
import { AuditService } from '../services/audit.service';
import { TaskPhaseService } from '../services/taskPhase.service';
import { ProjectRoutesModule } from './project.routes';

@Module({
  imports: [TypeOrmModule.forFeature([TaskPhase, AuditLog]), ProjectRoutesModule],
  controllers: [TaskPhaseController],
  providers: [TaskPhaseService, AuditService]
})
export class TaskPhaseRoutesModule {}
