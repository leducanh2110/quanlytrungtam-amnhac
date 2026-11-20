import { useState } from 'react';
import { userService } from '../api/user.js';
import useRemoteData from '../../../hooks/useRemoteData.js';

const fetchTeachers = () => userService.getTeachersAdmin();
export default function useTeacherOptions(requestKey, enabled) {
  const [revision, setRevision] = useState(0);
  const result = useRemoteData(`${requestKey}:${revision}`, fetchTeachers, enabled, 'Không thể tải danh sách giảng viên.');
  return { ...result, teachers: result.data?.teachers || [], reload: () => setRevision(value => value + 1) };
}
