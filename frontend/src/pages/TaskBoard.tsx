import { Button, Form, Input, InputNumber, Modal, Select, Space, Typography, message } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { subTaskApi } from '../api/subTask';
import { StatusBadge } from '../components/common/StatusBadge';
import { UserAvatar } from '../components/common/UserAvatar';
import { useProject } from '../hooks/useProject';
import { useTaskStore } from '../stores/taskStore';
import { SubTask, TaskStatus, User } from '../types';
import { formatDuration } from '../utils/formatDuration';

const columns = [TaskStatus.Todo, TaskStatus.InProgress, TaskStatus.Review, TaskStatus.Done];

export function TaskBoard() {
  const id = Number(useParams().id || 1);
  const { project } = useProject(id);
  const { tasks, phases, loadPhases } = useTaskStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    void loadPhases(id);
  }, [id, loadPhases]);

  const projectMembers: User[] = [
    ...(project?.manager ? [project.manager] : []),
    ...(project?.members?.map((m) => m.user) || [])
  ];

  const moveTask = async (taskId: number, status: TaskStatus) => {
    await subTaskApi.updateStatus(taskId, status);
    await loadPhases(id);
  };

  const handleCreateTask = async () => {
    try {
      const values = await form.validateFields();
      await subTaskApi.create({
        ...values,
        status: TaskStatus.Todo,
        estimatedHours: String(values.estimatedHours || 0),
        actualHours: '0'
      });
      message.success('子任务已创建');
      setModalOpen(false);
      form.resetFields();
      void loadPhases(id);
    } catch {
      // error handled by interceptor or form validation
    }
  };

  return (
    <>
      <div className="page-title">
        <div>
          <Typography.Title level={2}>{project?.name || '项目'} · 任务看板</Typography.Title>
          <Typography.Text type="secondary">按任务状态推进，现场负责人可直接更新流转状态</Typography.Text>
        </div>
        <Space>
          <Link to={`/projects/${id}`}>
            <Button>项目详情</Button>
          </Link>
          <Link to={`/projects/${id}/gantt`}>
            <Button>甘特图</Button>
          </Link>
          <Button type="primary" onClick={() => setModalOpen(true)}>
            新增子任务
          </Button>
        </Space>
      </div>
      <div className="board">
        {columns.map((status) => (
          <div className="board-column" key={status}>
            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
              <StatusBadge value={status} />
              <Typography.Text type="secondary">{tasks.filter((task) => task.status === status).length}</Typography.Text>
            </Space>
            {tasks
              .filter((task) => task.status === status)
              .map((task: SubTask) => (
                <div className="task-card" key={task.id}>
                  <Typography.Text strong>{task.name}</Typography.Text>
                  <p>{task.description}</p>
                  <Space direction="vertical" size={8} style={{ width: '100%' }}>
                    <UserAvatar name={task.owner?.name} />
                    <Typography.Text type="secondary">
                      计划 {formatDuration(task.estimatedHours)} / 实际 {formatDuration(task.actualHours)}
                    </Typography.Text>
                    <Select
                      size="small"
                      value={task.status}
                      style={{ width: '100%' }}
                      options={columns.map((item) => ({ value: item, label: item }))}
                      onChange={(next) => void moveTask(task.id, next)}
                    />
                  </Space>
                </div>
              ))}
          </div>
        ))}
      </div>

      <Modal
        title="新增子任务"
        open={modalOpen}
        onOk={handleCreateTask}
        onCancel={() => {
          setModalOpen(false);
          form.resetFields();
        }}
        okText="创建"
        cancelText="取消"
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item
            label="任务名称"
            name="name"
            rules={[{ required: true, message: '请输入任务名称' }]}
          >
            <Input placeholder="请输入任务名称" maxLength={140} />
          </Form.Item>
          <Form.Item label="任务描述" name="description">
            <Input.TextArea placeholder="请输入任务描述" rows={3} maxLength={500} />
          </Form.Item>
          <Form.Item
            label="所属阶段"
            name="phaseId"
            rules={[{ required: true, message: '请选择所属阶段' }]}
          >
            <Select
              placeholder="请选择所属阶段"
              options={phases.map((phase) => ({ value: phase.id, label: phase.name }))}
            />
          </Form.Item>
          <Form.Item
            label="负责人"
            name="ownerId"
            rules={[{ required: true, message: '请选择负责人' }]}
            tooltip="仅可选择当前项目成员"
          >
            <Select
              placeholder="请选择负责人"
              options={projectMembers.map((u: User) => ({ value: u.id, label: u.name }))}
              disabled={projectMembers.length === 0}
            />
          </Form.Item>
          <Form.Item label="预估工时(小时)" name="estimatedHours">
            <InputNumber min={0} step={0.5} style={{ width: '100%' }} placeholder="请输入预估工时" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
