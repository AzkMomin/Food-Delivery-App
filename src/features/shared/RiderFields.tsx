// The form fields of a rider, in groups: used to create a rider and to change their details.
import { VEHICLE_TYPES, type VehicleType } from '../../../shared/constants.ts';
import type { RiderDetails } from '../../../shared/types.ts';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Form.tsx';

export interface RiderValues extends RiderDetails {
  vehicleType: VehicleType;
  vehicleNumber: string;
}

export const emptyRider: RiderValues = {
  vehicleType: 'motorbike',
  vehicleNumber: '',
  licenceNumber: '',
  address: '',
  alternatePhone: '',
  accountName: '',
  accountNumber: '',
  ifsc: '',
};

export function RiderFields({
  values,
  errors,
  onChange,
}: {
  values: RiderValues;
  errors: Record<string, string>;
  onChange: (patch: Partial<RiderValues>) => void;
}) {
  const bind = (key: Exclude<keyof RiderValues, 'vehicleType'>) => ({
    value: values[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => onChange({ [key]: e.target.value }),
  });
  return (
    <>
      <TextField label="Alternate mobile number" optional type="tel" inputMode="tel" autoComplete="off" {...bind('alternatePhone')} />
      <TextAreaField label="Address" optional rows={2} maxLength={300} {...bind('address')} />
      <fieldset className="form-group">
        <legend>Vehicle</legend>
        <div className="form-grid">
          <SelectField label="Vehicle" value={values.vehicleType} onChange={(e) => onChange({ vehicleType: e.target.value as VehicleType })}>
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type[0]!.toUpperCase() + type.slice(1)}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Vehicle number"
            optional={values.vehicleType === 'bicycle'}
            autoCapitalize="characters"
            autoComplete="off"
            {...bind('vehicleNumber')}
          />
          <TextField label="Driving licence number" optional autoCapitalize="characters" autoComplete="off" {...bind('licenceNumber')} />
        </div>
      </fieldset>
      <fieldset className="form-group">
        <legend>Bank account</legend>
        <div className="form-grid">
          <TextField label="Account holder" optional autoComplete="off" {...bind('accountName')} />
          <TextField label="Account number" optional inputMode="numeric" autoComplete="off" {...bind('accountNumber')} />
          <TextField label="IFSC code" optional autoCapitalize="characters" autoComplete="off" placeholder="SBIN0001234" {...bind('ifsc')} />
        </div>
      </fieldset>
    </>
  );
}
