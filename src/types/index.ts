export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';

export type Appointment = {
  id: string;
  reference: string;
  customerName: string;
  serviceName: string;
  staffName: string;
  time: string;
  status: AppointmentStatus;
};

export type Service = {
  id: string;
  name: string;
  category: string;
  price: number;
  duration: number;
  active: boolean;
};
