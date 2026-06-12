import { DeleteOutlined, PlusOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, Button, Descriptions, List, Modal, Select, Space, Tag, Typography, message } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { userApi } from '../api/user';
import { projectApi } from '../api/project';
import { ProgressBar } from '../components/common/ProgressBar';
import { StatusBadge } from '../components/common/StatusBadge';
import { useProject } from '../hooks/useProject';
import { ProjectMember, User } from '../types';
import { formatDate } from '../utils/formatDate';

export function ProjectDetail() {
  const id = Number(useParams().id || 1);
  const { project, loading, refresh } = useProject(id);
  const [users, setUsers] = useState<User[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  useEffect(() => {
    void userApi.list().then(setUsers);
  }, []);

  const members = project?.members || [];
  const memberUserIds = members.map((m) => m.userId);
  const availableUsers = users.filter((u) => !memberUserIds.includes(u.id) && u.id !== project?.managerId);

  const handleAddMember = async () => {
    if (!selectedUserId) {
      message.warning('请选择要添加的人员');
      return;
    }
    try {
      await projectApi.addMember(id, selectedUserId);
      message.success('已添加项目成员');
      setAddModalOpen(false);
      setSelectedUserId(null);
      void refresh();
    } catch {
      // error handled by interceptor
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    Modal.confirm({
      title: '确认移除成员',
      content: `确定要将「${member.user.name}」从该项目中移除吗？`,
      okText: '移除',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await projectApi.removeMember(id, member.userId);
          message.success('已移除项目成员');
          void refresh();
        } catch {
          // error handled by interceptor
        }
      }
    });
  };

  const formatAmount = (value: string) => {
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    return `¥ ${num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <>
      <div className="page-title">
        <div>
          <Typography.Title level={2}>{project?.name || '项目详情'}</Typography.Title>
          <Typography.Text type="secondary">{project?.address || '加载中...'}</Typography.Text>
        </div>
        <Space>
          <Link to={`/projects/${id}/gantt`}>
            <Button>甘特图</Button>
          </Link>
          <Link to={`/projects/${id}/board`}>
            <Button>任务看板</Button>
          </Link>
        </Space>
      </div>

      <div className="grid-two" style={{ marginBottom: 16 }}>
        <div className="surface">
          <Typography.Title level={4}>项目信息</Typography.Title>
          {loading ? (
            <Typography.Text>加载中...</Typography.Text>
          ) : (
            <Descriptions column={2} size="small">
              <Descriptions.Item label="项目状态">
                {project && <StatusBadge value={project.status} />}
              </Descriptions.Item>
              <Descriptions.Item label="项目进度">
                {project && <ProgressBar value={project.progress} size="small" />}
              </Descriptions.Item>
              <Descriptions.Item label="合同金额">{project && formatAmount(project.contractAmount)}</Descriptions.Item>
              <Descriptions.Item label="项目负责人">
                {project?.manager && (
                  <Space>
                    <Avatar size="small" icon={<UserOutlined />} style={{ background: '#315f72' }}>
                      {project.manager.name?.slice(0, 1)}
                    </Avatar>
                    <span>{project.manager.name}</span>
                    <Tag color="gold">负责人</Tag>
                  </Space>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="开工日期">{project && formatDate(project.startDate)}</Descriptions.Item>
              <Descriptions.Item label="计划竣工">{project && formatDate(project.plannedEndDate)}</Descriptions.Item>
              {project?.actualEndDate && (
                <Descriptions.Item label="实际竣工">{formatDate(project.actualEndDate)}</Descriptions.Item>
              )}
            </Descriptions>
          )}
        </div>

        <div className="surface">
          <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 12 }}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              项目成员
            </Typography.Title>
            <Button type="primary" icon={<PlusOutlined />} size="small" onClick={() => setAddModalOpen(true)}>
              添加成员
            </Button>
          </Space>

          <List
            size="small"
            locale={{ emptyText: '暂无项目成员' }}
            dataSource={[
              ...(project?.manager
                ? [{ id: -1, userId: project.managerId, user: project.manager, isManager: true } as unknown as ProjectMember & { isManager: boolean }]
                : []),
              ...(members as Array<ProjectMember & { isManager?: boolean }>)
            ]}
            renderItem={(member) => (
              <List.Item
                actions={
                  !member.isManager
                    ? [
                        <Button
                          key="remove"
                          type="text"
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          onClick={() => handleRemoveMember(member)}
                        >
                          移除
                        </Button>
                      ]
                    : undefined
                }
              >
                <List.Item.Meta
                  avatar={
                    <Avatar icon={<UserOutlined />} style={{ background: '#315f72' }}>
                      {member.user?.name?.slice(0, 1)}
                    </Avatar>
                  }
                  title={
                    <Space>
                      <span>{member.user?.name}</span>
                      {member.isManager && <Tag color="gold">负责人</Tag>}
                    </Space>
                  }
                  description={member.user?.email}
                />
              </List.Item>
            )}
          />
        </div>
      </div>

      <Modal
        title="添加项目成员"
        open={addModalOpen}
        onOk={handleAddMember}
        onCancel={() => {
          setAddModalOpen(false);
          setSelectedUserId(null);
        }}
        okText="添加"
        cancelText="取消"
      >
        <Select
          style={{ width: '100%' }}
          placeholder="选择要添加的人员"
          value={selectedUserId ?? undefined}
          onChange={(value) => setSelectedUserId(value)}
          options={availableUsers.map((u) => ({ value: u.id, label: `${u.name}${u.email ? ` (${u.email})` : ''}` }))}
          showSearch
          optionFilterProp="label"
          filterOption={(input, option) => ((option?.label as string) || '').toLowerCase().includes(input.toLowerCase())}
        />
        {availableUsers.length === 0 && (
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 12 }}>
            所有人员已在该项目中
          </Typography.Text>
        )}
      </Modal>
    </>
  );
}
